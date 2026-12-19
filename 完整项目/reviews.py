"""评价功能，恢复原有评分、图片、标签、回复和管理规则。"""
import base64, re
from core import BusinessError, need, text, now
from db import rows, notify
REVIEW_TAGS = ['物美价廉', '外观好看', '描述相符', '成色很新', '描述不符', '成色一般', '沟通顺畅', '交付准时', '沟通不畅', '交付迟到']
REVIEW_TAG_SET = set(REVIEW_TAGS)
REVIEW_TABLE_DDL = "CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY,order_id INTEGER REFERENCES orders(id),author INTEGER REFERENCES users(id),rating INTEGER NOT NULL CHECK(rating BETWEEN 10 AND 50),body TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,hidden_reason TEXT NOT NULL DEFAULT '',hidden_at INTEGER NOT NULL DEFAULT 0,hidden_by INTEGER REFERENCES users(id),UNIQUE(order_id,author))"
MAX_REVIEW_IMAGES = 3
MAX_REVIEW_IMAGE_BYTES = 5 * 1024 * 1024
def review_rating(value):
    need(not isinstance(value, bool), '评分必须为1.0至5.0')
    try:
        number = float(value)
        tenths = round(number * 10)
    except (TypeError, ValueError, OverflowError):
        raise BusinessError('评分必须为1.0至5.0')
    need(abs(number * 10 - tenths) < 1e-06, '评分最小单位为0.1')
    need(10 <= tenths <= 50, '评分必须为1.0至5.0')
    return int(tenths)
def review_tag_values(data):
    raw = data.get('tags')
    if raw in (None, ''):
        return []
    need(isinstance(raw, list), '标签格式无效')
    tags = []
    for tag in raw:
        need(isinstance(tag, str) and tag in REVIEW_TAG_SET, '包含无效标签')
        need(tag not in tags, '标签不能重复')
        tags.append(tag)
    need(len(tags) <= 3, '最多选择3个标签')
    return tags
def review_image_values(data):
    raw = data.get('images')
    if raw in (None, ''):
        return []
    need(isinstance(raw, list), '图片格式无效')
    need(len(raw) <= MAX_REVIEW_IMAGES, f'最多上传{MAX_REVIEW_IMAGES}张图片')
    images = []
    for image in raw:
        need(isinstance(image, str), '图片格式无效')
        match = re.match('data:image/(png|jpeg);base64,(.+)$', image, re.S)
        need(match is not None, '仅支持PNG或JPEG图片')
        try:
            content = base64.b64decode(match.group(2), validate=True)
        except Exception:
            raise BusinessError('图片格式无效')
        need(len(content) <= MAX_REVIEW_IMAGE_BYTES, '单张图片不超过5MB')
        need(content.startswith(b'\x89PNG\r\n\x1a\n') or content.startswith(b'\xff\xd8\xff'), '图片内容无效')
        images.append(('image/png' if match.group(1) == 'png' else 'image/jpeg', content))
    return images
def review_payloads(db, review_rows, include_hidden=False):
    if not review_rows:
        return []
    ids = [row['id'] for row in review_rows]
    marks = ','.join('?' * len(ids))
    tags = {x: [] for x in ids}
    images = {x: [] for x in ids}
    replies = {}
    for item in db.execute(f'SELECT review_id,tag FROM review_tags WHERE review_id IN ({marks}) ORDER BY tag', ids):
        tags[item['review_id']].append(item['tag'])
    for item in db.execute(f'SELECT id,review_id,mime FROM review_images WHERE review_id IN ({marks}) ORDER BY position,id', ids):
        images[item['review_id']].append({'id': item['id'], 'mime': item['mime']})
    for item in db.execute(f'SELECT review_id,seller,body,created,updated FROM review_replies WHERE review_id IN ({marks})', ids):
        replies[item['review_id']] = {'seller': item['seller'], 'body': item['body'], 'created': item['created'], 'updated': item['updated']}
    result = []
    for row in review_rows:
        item = dict(row)
        item['rating'] = item['rating'] / 10
        item['tags'] = tags[item['id']]
        item['images'] = images[item['id']]
        item['reply'] = replies.get(item['id'])
        if not include_hidden:
            for key in ['hidden', 'hidden_reason', 'hidden_at', 'hidden_by']:
                item.pop(key, None)
        result.append(item)
    return result
def product_reviews(db, product_id):
    found = db.execute("SELECT r.*,u.name author_name FROM reviews r JOIN users u ON u.id=r.author JOIN orders o ON o.id=r.order_id WHERE o.product=? AND o.status='已完成' AND o.buyer=r.author AND r.hidden=0 ORDER BY r.created DESC,r.id DESC", (product_id,)).fetchall()
    return review_payloads(db, found)
def order_review(db, order_id):
    found = db.execute("SELECT r.*,u.name author_name FROM reviews r JOIN users u ON u.id=r.author JOIN orders o ON o.id=r.order_id WHERE r.order_id=? AND o.status='已完成' AND o.buyer=r.author AND r.hidden=0", (order_id,)).fetchone()
    return review_payloads(db, [found])[0] if found else None
def review_tag_counts(reviews):
    counts = {}
    for review in reviews:
        for tag in review['tags']:
            counts[tag] = counts.get(tag, 0) + 1
    return [{'tag': tag, 'count': counts[tag]} for tag in REVIEW_TAGS if counts.get(tag)]
def seller_page(db, seller_id):
    seller = db.execute('SELECT id,name FROM users WHERE id=?', (seller_id,)).fetchone()
    need(seller is not None, '卖家不存在')
    summary = db.execute("SELECT round(avg(r.rating)/10.0,1) rating,count(*) review_count FROM reviews r JOIN orders o ON o.id=r.order_id WHERE o.seller=? AND o.status='已完成' AND o.buyer=r.author AND r.hidden=0", (seller_id,)).fetchone()
    completed_count = db.execute("SELECT count(*) FROM orders WHERE seller=? AND status='已完成'", (seller_id,)).fetchone()[0]
    active = rows(db, "SELECT p.id,p.title,p.price,p.category,p.condition,p.status,p.created FROM products p WHERE p.seller=? AND p.status IN ('在售','已预订') AND p.frozen=0 ORDER BY p.created DESC,p.id DESC", (seller_id,))
    sold = rows(db, "SELECT p.id,p.title,p.price,p.category,p.condition,p.status,(SELECT max(o.completed) FROM orders o WHERE o.product=p.id AND o.status='已完成') completed FROM products p WHERE p.seller=? AND p.status='已售出' AND p.frozen=0 ORDER BY completed DESC,p.id DESC", (seller_id,))
    review_rows = rows(db, "SELECT r.*,u.name author_name,o.product product_id,o.title product_title,o.completed,CASE WHEN p.id IS NOT NULL AND p.frozen=0 AND p.status IN ('在售','已预订','已售出') THEN 1 ELSE 0 END product_public FROM reviews r JOIN users u ON u.id=r.author JOIN orders o ON o.id=r.order_id LEFT JOIN products p ON p.id=o.product WHERE o.seller=? AND o.status='已完成' AND o.buyer=r.author AND r.hidden=0 ORDER BY r.created DESC,r.id DESC", (seller_id,))
    reviews = review_payloads(db, review_rows)
    return {'seller': {'id': seller['id'], 'name': seller['name']}, 'stats': {'rating': summary['rating'], 'review_count': summary['review_count'], 'completed_count': completed_count, 'active_count': len(active), 'sold_count': len(sold)}, 'items': {'active': active, 'sold': sold}, 'reviews': reviews, 'tag_counts': review_tag_counts(reviews)}

def submit_review(db, user, d, action=None):
    from services import own_order, administrator, get
    uid = user["id"]
    order = own_order(db, user, d)
    oid = order['id']
    need(order['status'] == '已完成', '仅已完成订单可评价')
    need(uid == order['buyer'], '只有买家可以评价卖家')
    need(not db.execute('SELECT 1 FROM reviews WHERE order_id=?', (oid,)).fetchone(), '该订单已评价，可在原评价下补充文字')
    need(not db.execute('SELECT 1 FROM review_deleted WHERE order_id=?', (oid,)).fetchone(), '该订单评价已关闭')
    rating = review_rating(d.get('rating'))
    body = text(d, 'body', 1, 200)
    tags = review_tag_values(d)
    images = review_image_values(d)
    stamp = now()
    cur = db.execute('INSERT INTO reviews(order_id,author,rating,body,created,updated) VALUES(?,?,?,?,?,?)', (oid, uid, rating, body, stamp, stamp))
    rid = cur.lastrowid
    for tag in tags:
        db.execute('INSERT INTO review_tags(review_id,tag) VALUES(?,?)', (rid, tag))
    for position, (mime, content) in enumerate(images):
        db.execute('INSERT INTO review_images(review_id,mime,bytes,position) VALUES(?,?,?,?)', (rid, mime, content, position))
    notify(db, order['seller'], '收到新的商品评价', order['product'])


def append_review(db, user, d, action=None):
    from services import own_order, administrator, get
    uid = user["id"]
    order = own_order(db, user, d)
    oid = order['id']
    need(order['status'] == '已完成', '仅已完成订单可补充评价')
    need(uid == order['buyer'], '只有买家可以补充评价')
    review = db.execute('SELECT * FROM reviews WHERE order_id=? AND author=? AND hidden=0', (oid, uid)).fetchone()
    need(review is not None, '评价不存在或不可用')
    body = text(d, 'body', 1, 100)
    db.execute('UPDATE reviews SET body=?,updated=? WHERE id=?', (review['body'] + '\n' + body, now(), review['id']))
    notify(db, order['seller'], '买家补充了评价内容', order['product'])


def reply_review(db, user, d, action=None):
    from services import own_order, administrator, get
    uid = user["id"]
    order = own_order(db, user, d)
    oid = order['id']
    need(uid == order['seller'], '只有卖家可以回复评价')
    need(order['status'] == '已完成', '仅已完成订单可回复评价')
    review = db.execute('SELECT * FROM reviews WHERE order_id=? AND hidden=0', (oid,)).fetchone()
    need(review is not None, '评价不存在或不可用')
    body = text(d, 'body', 1, 200)
    existing = db.execute('SELECT * FROM review_replies WHERE review_id=?', (review['id'],)).fetchone()
    if existing:
        db.execute('UPDATE review_replies SET body=?,updated=? WHERE id=?', (body, now(), existing['id']))
    else:
        db.execute('INSERT INTO review_replies(review_id,seller,body,created,updated) VALUES(?,?,?,?,?)', (review['id'], uid, body, now(), now()))
    notify(db, review['author'], '卖家回复了你的评价', order['product'])


def delete_reply(db, user, d, action=None):
    from services import own_order, administrator, get
    uid = user["id"]
    order = own_order(db, user, d)
    oid = order['id']
    need(uid == order['seller'], '只有卖家可以删除回复')
    db.execute('DELETE FROM review_replies WHERE review_id=(SELECT id FROM reviews WHERE order_id=?)', (oid,))


def manage_review(db, user, d, action=None):
    from services import own_order, administrator, get
    uid = user["id"]
    administrator(user)
    review = get(db, d, 'reviews')
    reason = text(d, 'reason', 2, 500)
    if action == 'hide_review':
        db.execute('UPDATE reviews SET hidden=1,hidden_reason=?,hidden_at=?,hidden_by=? WHERE id=?', (reason, now(), uid, review['id']))
    elif action == 'unhide_review':
        db.execute("UPDATE reviews SET hidden=0,hidden_reason='',hidden_at=0,hidden_by=NULL WHERE id=?", (review['id'],))
    else:
        d['_deleted_review'] = {'order_id': review['order_id'], 'author': review['author'], 'rating': review['rating'], 'body': review['body'][:200]}
        db.execute('INSERT OR REPLACE INTO review_deleted(order_id,author,reason,created) VALUES(?,?,?,?)', (review['order_id'], review['author'], reason, now()))
        db.execute('DELETE FROM reviews WHERE id=?', (review['id'],))
