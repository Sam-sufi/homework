async function market(){
    main.innerHTML=`<section class="hero"><div class="hero-copy"><span class="eyebrow">LESS WASTE, MORE STORIES</span><h1>让闲置，<br>在校园里继续发光。</h1><p>课本、台灯、骑行装备。把用不上的，交给需要的人。</p><a class="button" href="#publish">发布一件闲置 ↗</a></div><div class="hero-art" aria-hidden="true"><div class="book-art">拾</div></div></section><div class="section-title"><h2>逛逛校园闲置</h2><small>当面看货 · 校内交接</small></div><form id="search" class="filter"><label>搜索物品<input name="q" placeholder="搜教材、台灯、自行车…"></label><label>分类<select name="category"><option value="">全部分类</option>${categories.map(c=>`<option>${c}</option>`).join('')}</select></label><label>最低价格<input name="min" type="number" min="0" placeholder="¥ 0"></label><label>最高价格<input name="max" type="number" min="0" placeholder="不限"></label><label>排序<select name="sort"><option value="time">最新发布</option><option value="price">价格从低到高</option><option value="rating">商家评分</option></select></label><button>查找物品</button></form><div id="results"></div>`;
    await search();
}
async function search(page=1){
    const form=document.querySelector('#search');
    const q=new URLSearchParams(new FormData(form));
    q.set('page',page);
    const d=await api('products?'+q);
    if(form.isConnected)document.querySelector('#results').innerHTML=cards(d.products)+pager(d,'market');
}

async function detail(id){
    currentProduct=null;currentReviews=[];currentTagCounts=[];reviewTag='';
    const d=await api('product?id='+id),p=d.product;currentProduct=p;currentReviews=d.reviews||[];currentTagCounts=d.tag_counts||[];
    const orderButton=me?.id!==p.seller?(p.status==='在售'&&!p.frozen?button('order','下单并占用',id,''):''):p.status==='在售'?button('shelve','下架后编辑',id):['已下架','已驳回'].includes(p.status)?button('edit_form','编辑并重新提交',id):'';
    const favoriteButton=['在售','已预订'].includes(p.status)&&!p.frozen
        ? button('favorite', d.favorite ? '取消收藏' : '收藏', id, '', 'data-desired="'+(!d.favorite)+'"') : '';
    main.innerHTML=`<a href="#market" class="muted">← 返回闲置集市</a><div class="split detail"><div class="panel detail-art">${gallery(p)}</div><div class="panel"><span class="badge">${esc(p.category)} · ${esc(p.condition)}</span><h1>${esc(p.title)}</h1><div class="price">¥ ${money(p.price)}</div><p class="muted"><a href="#seller/${p.seller}" class="seller-link">${esc(p.seller_name)}</a> · ${esc(p.frozen?'违规冻结':p.status)}</p><div class="rating-summary"><span><small>商品评分</small> ${ratingLine(p.product_rating,p.product_rating_count)}</span><a href="#seller/${p.seller}" class="rating-summary-link"><small>商家评分</small> ${ratingLine(p.seller_rating,p.seller_rating_count)}</a></div><p class="details">${esc(p.description)}</p>${p.reason?`<p>处理说明：${esc(p.reason)}</p>`:''}<div class="actions">${orderButton}${me?.id!==p.seller?button('contact','和卖家沟通 / 议价',id):''}${favoriteButton}${button('report','举报',id)}</div><p class="muted">线下结算，约定校内地点交接；卖家须在下单后24小时内接单，超时自动取消。</p></div></div><div class="panel"><h2 id="talk">物品咨询与议价</h2><div id="offers"></div>${negotiate(p)}${me?`<div id="messages"></div><form id="message" class="row" data-id="${id}">${me.id===p.seller?'<label>回复对象<select name="receiver" required></select></label>':`<input type="hidden" name="receiver" value="${p.seller}">`}<label>咨询内容<input name="body" maxlength="1000" required placeholder="咨询成色、交接时间…"></label><button>发送消息</button></form><p class="muted">聊天仅参与双方可见，每5秒更新。</p>`:'<a href="#login">登录后与卖家交流</a>'}</div><div class="panel review-panel"><div class="section-title"><h2>交易评价</h2><small>仅买家可评价卖家 · <a href="#seller/${p.seller}">查看卖家全部评价（${p.seller_rating_count||0}）</a></small></div><div id="tagfilter"></div><div id="reviewlist"></div></div>`;
    renderReviews();
    if(me){await messages(id);timer=setInterval(()=>messages(id).catch(()=>{}),5000)}
}
function renderReviews(){
    const filter=document.querySelector('#tagfilter'),list=document.querySelector('#reviewlist');if(!filter||!list)return;
    filter.innerHTML=reviewTagChips(currentTagCounts,reviewTag);
    const filtered=reviewTag?currentReviews.filter(r=>(r.tags||[]).includes(reviewTag)):currentReviews;
    list.innerHTML=filtered.length?filtered.map(r=>reviewCard(r,currentProduct)).join(''):`<div class="empty">${currentReviews.length?'该标签下暂无评价。':'暂时没有已完成交易的评价。'}</div>`;
}
async function messages(id){const d=await api('messages?id='+id);const el=document.querySelector('#messages');if(!el||!me||currentProduct?.id!==Number(id))return;
    showOffers(d.offers);
    if(me.id===currentProduct.seller){
        const select=document.querySelector('#message select');
        const old=select.value;
        const buyers=new Map(d.messages.filter(m=>m.sender!==me.id).map(m=>[String(m.sender),m.sender_name]));
        select.replaceChildren(...Array.from(buyers,([id,name])=>new Option(name+' #'+id,id)));
        if(buyers.has(old))select.value=old;
        select.form.hidden=!buyers.size;
    }
    el.innerHTML=d.messages.map(m=>`<div class="msg"><strong>${esc(m.sender_name)}（ID ${m.sender}）→ ${esc(m.receiver_name)}</strong><small>　${date(m.created)}</small><br>${esc(m.body)}</div>`).join('')||'<p class="muted">还没有咨询，打个招呼吧。</p>'}
function sellerItemRow(p,sold){
    const when=sold&&p.completed?` · 售出 ${date(p.completed)}`:'';
    return `<a class="item-row" href="#detail/${p.id}"><div class="item-copy"><span class="badge ${p.status==='已售出'?'warn':''}">${esc(p.status)}</span><strong>${esc(p.title)}</strong><p class="muted">${esc(p.category)} · ${esc(p.condition)}${when}</p></div><span class="item-price">¥ ${money(p.price)}</span></a>`;
}
function sellerItems(items,sold){
    return items&&items.length?`<div class="seller-items">${items.map(p=>sellerItemRow(p,sold)).join('')}</div>`:`<div class="empty">${sold?'还没有已售出的物品。':'当前没有在售物品。'}</div>`;
}
function sellerReviews(){
    if(!sellerData)return '';
    const all=sellerData.reviews||[],filtered=sellerReviewTag?all.filter(r=>(r.tags||[]).includes(sellerReviewTag)):all;
    return `${reviewTagChips(sellerData.tag_counts||[],sellerReviewTag,'seller_filter_tag')}${filtered.length?filtered.map(r=>reviewCard(r,{seller:sellerData.seller.id},false)).join(''):`<div class="empty">${all.length?'该标签下暂无评价。':'卖家还没有收到评价。'}</div>`}`;
}
function renderSellerPage(){
    if(!sellerData)return;
    const s=sellerData.seller,st=sellerData.stats,tabs=[['active','在售物品',st.active_count],['sold','已售出',st.sold_count],['reviews','全部评价',st.review_count]];
    const content=sellerTab==='active'?sellerItems(sellerData.items.active,false):sellerTab==='sold'?sellerItems(sellerData.items.sold,true):sellerReviews();
    main.innerHTML=`<a href="#market" class="muted">← 返回闲置集市</a><section class="panel seller-head"><div class="seller-identity"><div class="seller-avatar">${esc((s.name||'校')[0])}</div><div><span class="eyebrow">CAMPUS SELLER</span><h1>${esc(s.name)}</h1><p class="muted">校园卖家 · ID ${s.id}</p></div></div><div class="seller-stats"><div class="seller-stat"><small>卖家评分</small>${ratingLine(st.rating,st.review_count)}</div><div class="seller-stat"><strong>${st.completed_count}</strong><small>完成订单</small></div><div class="seller-stat"><strong>${st.active_count}</strong><small>在售物品</small></div><div class="seller-stat"><strong>${st.sold_count}</strong><small>已售物品</small></div></div></section><div class="tabs seller-tabs">${tabs.map(([k,label,count])=>`<button class="${sellerTab===k?'active':'secondary'}" data-seller-tab="${k}">${label} <small>${count}</small></button>`).join('')}</div><div id="seller-content">${content}</div>`;
}
async function sellerPage(id){
    sellerData=await api('seller?id='+id);sellerTab='active';sellerReviewTag='';renderSellerPage();
}
