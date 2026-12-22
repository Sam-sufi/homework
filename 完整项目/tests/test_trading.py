import unittest
import base64
import test_app as base
from app import connect, now


class TradingTests(unittest.TestCase):
    setUp = base.PlatformTests.setUp
    tearDown = base.PlatformTests.tearDown
    ok = base.PlatformTests.ok
    order = base.PlatformTests.order
    accept = base.PlatformTests.accept

    def test_timeout_once_and_relist(self):
        oid = self.order()
        with connect(self.db) as db:
            db.execute('UPDATE orders SET created=? WHERE id=?',(now()-86400,oid))
        for _ in range(2):
            order = self.seller.req('orders?page=1')[1]['orders'][0]
            self.assertEqual(order['status'],'已关闭')
        self.assertEqual(self.buyer.req('product?id=1')[1]['product']['status'],'在售')
        with connect(self.db) as db:
            body = f"《{order['title']}》卖家24小时未接单，订单已自动取消"
            recipients = [row[0] for row in db.execute(
                "SELECT user_id FROM notice_queue WHERE product=? AND body=?",
                (order['product'], body))]
            self.assertCountEqual(recipients, [order['buyer'], order['seller']])
        self.assertNotEqual(oid,self.order())

    def test_accepted_order_is_preserved(self):
        oid = self.order()
        self.accept(oid)
        with connect(self.db) as db:
            db.execute('UPDATE orders SET created=? WHERE id=?',(now()-90000,oid))
        self.assertEqual(self.buyer.req('orders')[1]['orders'][0]['status'],'待交付')

    def test_ban_and_restore_market(self):
        self.ok(self.admin,'ban',dict(id=2,days=7,reason='测试封禁'))
        self.assertFalse(self.buyer.req('products')[1]['products'])
        self.ok(self.admin,'unban',dict(id=2,reason='恢复账号'))
        self.assertTrue(self.buyer.req('products')[1]['products'])

    def test_paging(self):
        first = self.buyer.req('products?size=2&page=1')[1]
        second = self.buyer.req('products?size=2&page=2')[1]
        self.assertEqual(first['pages'],3)
        self.assertEqual(len({p['id'] for p in first['products']+second['products']}),4)

    def test_photos(self):
        photos=['data:image/jpeg;base64,'+base64.b64encode(bytes([255,216,255,i])).decode() for i in range(4)]
        data=dict(title='测试照片',description='这是一件用于测试图片的商品',category='其他闲置',condition='九成新',price='20',images=photos,cover=2)
        for bad in [dict(images=photos*2),dict(cover=4),dict(images=[photos[0],'bad'],cover=0)]:
            self.assertEqual(self.seller.req('publish',dict(data,**bad))[0],400)
        self.ok(self.seller,'publish',data)
        with connect(self.db) as db:
            pid=db.execute('SELECT max(id) FROM products').fetchone()[0]
        p=self.seller.req(f'product?id={pid}')[1]['product']
        self.assertEqual(p['image'],photos[2])
        self.assertEqual(p['images'],[photos[2],photos[0],photos[1],photos[3]])

    def test_price_and_privacy(self):
        self.ok(self.buyer,'offer',dict(id=1,amount='1.25'))
        offer=self.seller.req('messages?id=1')[1]['offers'][0]
        self.assertFalse(self.admin.req('messages?id=1')[1]['offers'])
        decision=dict(id=offer['id'],approve=True)
        self.assertEqual(self.buyer.req('decide_offer',decision)[0],400)
        self.ok(self.seller,'decide_offer',decision)
        self.assertEqual(self.buyer.req('order',dict(id=1,expected_price=1))[0],400)
        self.ok(self.buyer,'order',dict(id=1,expected_price=125))
        self.assertEqual(self.buyer.req('orders')[1]['orders'][0]['price'],125)

    def test_wanted_replies_and_permissions(self):
        self.ok(self.buyer,'post_want',dict(title='收台灯',body='七成新即可',budget=25))
        wid=self.seller.req('wants')[1]['wants'][0]['id']
        self.ok(self.seller,'reply_want',dict(id=wid,body='我有一盏'))
        self.assertEqual(len(self.buyer.req('wants')[1]['wants'][0]['replies']),1)
        self.assertEqual(self.seller.req('close_want',dict(id=wid))[0],400)
        self.ok(self.buyer,'close_want',dict(id=wid))
        self.assertFalse(self.seller.req('wants')[1]['wants'])
        self.assertEqual(self.seller.req('reply_want',dict(id=wid,body='追加'))[0],400)

    def test_report_penalties(self):
        for pid, penalty in enumerate(['warn','freeze','ban7','ban30','permanent'],1):
            with self.subTest(penalty=penalty):
                self.ok(self.buyer,'report',dict(id=pid,body='描述不符'))
                rid=self.admin.req('admin')[1]['reports'][0]['id']
                data=dict(id=rid,approve=True,reason='核实描述不符',penalty=penalty)
                self.assertEqual(self.seller.req('handle_report',data)[0],400)
                self.assertEqual(self.admin.req('handle_report',dict(data,penalty='invalid'))[0],400)
                start=now()
                self.ok(self.admin,'handle_report',data)
                self.assertEqual(self.admin.req('handle_report',data)[0],400)
                result=self.admin.req('admin')[1]
                self.assertIn('举报成立',result['reports'][0]['result'])
                item=next(p for p in result['products'] if p['id']==pid)
                self.assertEqual(item['frozen'],penalty!='warn')
                until=next(u for u in result['users'] if u['id']==item['seller'])['banned_until']
                if penalty in ('ban7','ban30'):
                    self.assertAlmostEqual(until-start,int(penalty[3:])*86400,delta=5)
                else:
                    self.assertEqual(until,253402300799 if penalty=='permanent' else 0)
                for client in (self.buyer,self.seller):
                    self.assertIn('核实描述不符',client.req('mine')[1]['notices'][0]['body'])
