"""订单超时、议价和求购。写操作使用调用方的事务。"""
from decimal import Decimal, InvalidOperation
from core import need, now, text, BusinessError
from db import notify, rows

DAY = 86400


def expire_orders(db):
    cutoff = now() - DAY
    where = "status='待接单' AND created<=?"
    if not db.execute("SELECT 1 FROM orders WHERE " + where, (cutoff,)).fetchone():
        return
    if not db.in_transaction:
        db.execute("BEGIN IMMEDIATE")
    for order in rows(db, "SELECT * FROM orders WHERE " + where, (cutoff,)):
        reason = '卖家24小时未接单，订单已自动取消'
        db.execute("UPDATE orders SET status='已关闭',note=? WHERE id=?", (reason, order['id']))
        db.execute("UPDATE products SET status='在售' WHERE id=? AND status='已预订'", (order['product'],))
        for uid in (order['buyer'], order['seller']):
            notify(db, uid, f"《{order['title']}》{reason}", order['product'])


def amount(data, key):
    try:
        value = Decimal(str(data.get(key)))
        need(value.is_finite() and Decimal('0.01') <= value <= 1000000
             and value == value.quantize(Decimal('.01')), '金额须为0.01到100万元，最多两位小数')
        return int(value * 100)
    except InvalidOperation:
        raise BusinessError('请填写有效金额')


def offer(db, user, data):
    pid, uid = int(data.get('id',0)), user['id']
    p = db.execute("""SELECT p.seller,p.price FROM products p JOIN users u ON p.seller=u.id
                      WHERE p.id=? AND p.status='在售' AND NOT p.frozen AND u.banned_until<=?""",
                   (pid, now())).fetchone()
    need(p and p['seller'] != uid, '该商品不可议价')
    price = amount(data, 'amount')
    need(price < p['price'], '出价须低于标价')
    db.execute("UPDATE offers SET status='已失效' WHERE product=? AND buyer=? AND status IN ('待回复','已接受')", (pid, uid))
    db.execute("INSERT INTO offers(product,buyer,amount,status,created) VALUES(?,?,?,'待回复',?)",
               (pid, uid, price, now()))
    db.execute("INSERT INTO messages(product,sender,receiver,body,created) VALUES(?,?,?,?,?)",
               (pid, uid, p['seller'], f'我想以 ¥{price/100:.2f} 购买，可以吗？', now()))
    notify(db, p['seller'], '收到新的议价请求', pid)


def decide_offer(db, user, data):
    row = db.execute("""SELECT o.* FROM offers o JOIN products p ON p.id=o.product
                        WHERE o.id=? AND p.seller=? AND o.status='待回复'
                        AND p.status='在售' AND NOT p.frozen""", (int(data.get('id',0)), user['id'])).fetchone()
    need(row, '无权处理或报价已失效')
    need(type(data.get('approve')) is bool, '请选择接受或拒绝')
    status = '已接受' if data['approve'] else '已拒绝'
    db.execute('UPDATE offers SET status=? WHERE id=?', (status, row['id']))
    notify(db, row['buyer'], f"卖家{status}你的出价 ¥{row['amount']/100:.2f}", row['product'])


def offers_for(db, pid, uid):
    return rows(db, """SELECT o.*,u.name FROM offers o JOIN users u ON u.id=o.buyer
        JOIN products p ON p.id=o.product WHERE o.product=? AND ? IN (o.buyer,p.seller)
        AND o.status IN ('待回复','已接受','已拒绝') ORDER BY o.id DESC""", (pid, uid))


def post_want(db, user, data):
    db.execute('INSERT INTO wants(owner,title,body,budget,created) VALUES(?,?,?,?,?)',
               (user['id'], text(data,'title',2,50), text(data,'body',2,500), amount(data,'budget'), now()))


def close_want(db, user, data):
    result = db.execute('UPDATE wants SET closed=1 WHERE id=? AND (owner=? OR ?=1) AND closed=0',
                        (int(data.get('id',0)), user['id'], user['role']=='admin'))
    need(result.rowcount, '无法关闭该求购')


def reply_want(db, user, data):
    wid = int(data.get('id',0))
    item = db.execute("""SELECT w.* FROM wants w JOIN users u ON u.id=w.owner
                         WHERE w.id=? AND NOT closed AND u.banned_until<=?""", (wid, now())).fetchone()
    need(item, '求购已关闭或不存在')
    db.execute('INSERT INTO want_replies(wanted,author,body,created) VALUES(?,?,?,?)',
               (wid, user['id'], text(data,'body',1,500), now()))
    if item['owner'] != user['id']:
        notify(db, item['owner'], f"求购《{item['title']}》有新回复，请到求购区查看")


def paginate(db, sql, args, query, key):
    size = min(40, max(1, int(query.get('size', 12))))
    total = db.execute('SELECT count(*) FROM (' + sql + ')', args).fetchone()[0]
    pages = max(1, (total + size - 1) // size)
    page = min(pages, max(1, int(query.get('page', 1))))
    return {key: rows(db, sql + ' LIMIT ? OFFSET ?', [*args, size, (page-1)*size]),
            'total': total, 'page': page, 'pages': pages}


def wants(db, query):
    result = paginate(db, """SELECT w.*,u.name FROM wants w JOIN users u ON u.id=w.owner
        WHERE NOT w.closed AND u.banned_until<=? AND w.title LIKE ? ORDER BY w.id DESC""",
        [now(), '%'+query.get('q','')+'%'], query, 'wants')
    for item in result['wants']:
        item['replies'] = rows(db, """SELECT r.*,u.name FROM want_replies r JOIN users u ON u.id=r.author
            WHERE r.wanted=? AND u.banned_until<=? ORDER BY r.id""", (item['id'], now()))
    return result
