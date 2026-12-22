async function reviewPage(oid){
    if(!auth())return;const d=await api('orders');const o=d.orders.find(x=>x.id===Number(oid));if(!o)throw new Error('订单不存在');
    const review=o.review;
    let content='';
    if(o.status!=='已完成')content='<div class="empty">订单完成后才能评价。</div>';
    else if(review){
        content=reviewCard(review,{seller:o.seller},false);
        if(me.id===o.buyer)content+=`<form id="appendform" class="form review-append" data-id="${o.id}"><label>补充文字（1—100字，只能追加；评分、图片、标签不可修改）<textarea name="body" minlength="1" maxlength="100" required placeholder="补充使用感受或交接情况"></textarea></label><button>追加文字</button></form>`;
        else if(me.id===o.seller)content+=`<form id="replyform" class="form review-reply" data-id="${o.id}"><label>卖家回复（1—200字）<textarea name="body" minlength="1" maxlength="200" required placeholder="回应买家的评价">${esc(review.reply?.body||'')}</textarea></label><p class="muted">修改会覆盖原回复，不保留历史。</p><div class="actions"><button>${review.reply?'保存回复':'提交回复'}</button>${review.reply?`<button type="button" class="danger" data-action="delete_reply" data-id="${o.id}">删除回复</button>`:''}</div></form>`;
    }else if(o.review_closed)content='<div class="empty">该订单评价已关闭。</div>';
    else if(o.reviewed)content='<div class="empty">评价暂不可用。</div>';
    else if(me.id===o.buyer)content=reviewForm(o);
    else if(me.id===o.seller)content='<div class="empty">买家还没有评价。</div>';
    main.innerHTML=`<a href="#orders" class="muted">← 返回我的交易</a><div class="section-title"><h1>评价订单 #${o.id}</h1><span class="badge">${esc(o.status)}</span></div><p class="muted">${esc(o.title)} · 买家 ${esc(o.buyer_name)} · 卖家 <a href="#seller/${o.seller}" class="seller-link">${esc(o.seller_name)}</a> · ¥ ${money(o.price)}</p><div class="panel">${content}</div>`;
}
function reviewForm(o){
    return `<form id="reviewform" class="form review-form" data-id="${o.id}"><label class="rating-label">评分（1.0—5.0，0.1 分步进）<span class="rating-control"><input id="rating" name="rating" type="range" min="1" max="5" step="0.1" value="5"><output id="ratingval">5.0</output></span></label><label>评价内容（1—200字）<textarea name="body" minlength="1" maxlength="200" required placeholder="描述商品成色、沟通和交接体验"></textarea></label><fieldset class="tag-picker"><legend>标签（最多选 3 个）</legend>${REVIEW_TAGS.map(t=>`<label class="check ${NEGATIVE_TAGS.has(t)?'neg':''}"><input type="checkbox" name="tags" value="${esc(t)}">${esc(t)}</label>`).join('')}</fieldset><label>图片（可选，最多 3 张，每张 5MB，PNG / JPEG）<input name="images" type="file" accept="image/png,image/jpeg" multiple></label><button>提交评价</button></form>`;
}

function deliveryHint(o, mine, pending, serverTime){
    if(pending)return '撤回申请正在审核，请等待管理员处理。';
    if(o.status==='待接单')return me.id===o.seller?'请与买家约定交付时间和地点。':'等待卖家接单并约定交付。';
    if(o.status==='争议处理中')return '等待管理员裁定，期间评价暂不展示。';
    const tips=[];
    if(o.status==='待交付')tips.push(mine?'你已确认，等待对方确认。':'请在线下交付完成后再确认。');
    if(o.withdraw_until)tips.push(o.withdraw_until>=serverTime?'可申请撤回至 '+date(o.withdraw_until):'已超过 2 小时撤回期限。');
    return tips.join(' ');
}

let orderPage=[];
async function orders(page=1){
    if(!auth())return;const d=await api('orders?page='+page);orderPage=d.orders;
    main.innerHTML=`<div class="section-title"><h1>我的交易</h1><small>下单 → 接单 → 线下交付 → 双方确认 → 买家评价</small></div>${d.orders.length?d.orders.map(o=>{
        const mine=me.id===o.buyer?o.buyer_confirm:o.seller_confirm;
        const pending=d.withdrawals.some(w=>w.order_id===o.id&&w.status==='待审核');
        const hint=deliveryHint(o,mine,pending,d.server_time);
        const review=o.review,reviewState=review?`<span class="badge">已评价 ${Number(review.rating).toFixed(1)}</span>`:o.review_closed?'<span class="badge warn">评价已关闭</span>':o.reviewed?'<span class="badge warn">评价暂不可用</span>':'';
        const reviewLink=o.status==='已完成'&&me.id===o.buyer&&!review&&!o.reviewed&&!o.review_closed?`<a class="button secondary" href="#review/${o.id}">评价</a>`:'';
        const appendLink=review&&me.id===o.buyer?`<a class="button secondary" href="#review/${o.id}">补充评价</a>`:'';
        const replyLink=review&&me.id===o.seller?`<a class="button secondary" href="#review/${o.id}">${review.reply?'修改回复':'回复评价'}</a>`:'';
        return `<article class="panel order"><div class="section-title"><h3>#${o.id} ${esc(o.title)}</h3><span class="badge">${esc(o.status)}${o.frozen?' · 商品冻结':''}</span></div><p>买家 ${esc(o.buyer_name)} · 卖家 <a href="#seller/${o.seller}" class="seller-link">${esc(o.seller_name)}</a> · ¥ ${money(o.price)} ${reviewState}</p>${o.status==='待接单'?`<p class="delivery-hint">请卖家在 ${date(o.created+86400)} 前接单，超时自动取消。</p>`:''}<p class="muted">约定：${esc(o.meeting||'接单时约定')} ${esc(o.place)}<br>买家确认：${date(o.buyer_confirm)}　卖家确认：${date(o.seller_confirm)}</p>${hint?`<p class="delivery-hint">${esc(hint)}</p>`:''}${o.note?`<p class="details">处理说明：${esc(o.note)}</p>`:''}<div class="actions">${o.status==='待接单'&&me.id===o.seller?button('accept','接受订单并约定交付',o.id):''}${['待接单','待交付'].includes(o.status)&&!o.buyer_confirm&&!o.seller_confirm?button('cancel',me.id===o.seller?'拒绝 / 取消订单':'取消订单',o.id):''}${o.status==='待交付'&&!mine?button('confirm',me.id===o.buyer?'确认已收到':'确认已交付',o.id,''):''}${o.status==='待交付'?button('dispute','发起争议',o.id):''}${!pending&&o.withdraw_until>=d.server_time?button('withdraw','申请撤回本人确认',o.id):''}${reviewLink}${appendLink}${replyLink}${button('history','撤回历史',o.id)}</div>${d.withdrawals.filter(w=>w.order_id===o.id).map(w=>`<p>撤回申请：${esc(w.status)} · ${esc(w.result||w.body)}</p>`).join('')}</article>`;
    }).join(''):'<div class="empty">还没有订单，去集市发现一件心仪物品。</div>'}`;
    main.insertAdjacentHTML('beforeend',pager(d,'orders'));
    for(const btn of main.querySelectorAll('[data-action="withdraw"]')){
        const order=d.orders.find(o=>o.id===Number(btn.dataset.id));
        setTimeout(()=>{
            if(!btn.isConnected)return;
            btn.closest('article').querySelector('.delivery-hint').textContent=deliveryHint(order,true,false,order.withdraw_until+1);
            btn.remove();
        },(order.withdraw_until-d.server_time+1)*1000);
    }
}
