function pager(data,section){
    if(data.pages<=1)return '';
    return `<div class="paging" data-section="${section}">
        <button class="secondary" data-page="${data.page-1}" ${data.page===1?'disabled':''}>上一页</button>
        <span>第 ${data.page} / ${data.pages} 页 · 共 ${data.total} 条</span>
        <button class="secondary" data-page="${data.page+1}" ${data.page===data.pages?'disabled':''}>下一页</button>
    </div>`;
}
main.addEventListener('click',async e=>{
    const b=e.target.closest('.paging > button[data-page]');
    if(!b)return;
    const load={market:search,wants:loadWants,admin:page=>renderAdmin(adminData,page),orders}[b.parentElement.dataset.section];
    try{
        await load(Number(b.dataset.page));
        (document.querySelector('#results')||main).scrollIntoView({block:'start'});
    }catch(err){toast(err.message)}
});

async function wants(){
    main.innerHTML=`<div class="section-title"><h1>求购区</h1><small>找教材、数码或生活用品</small></div>
        ${me?`<details class="panel"><summary>发布求购</summary>
        <form class="form" id="post_want">
            <label>想买什么<input name="title" required minlength="2" maxlength="50" placeholder="例如二手台灯"></label>
            <label>预算（元）<input type="number" required name="budget" min="0.01" max="1000000" step="0.01"></label>
            <label>具体要求<textarea name="body" required minlength="2" maxlength="500" placeholder="介绍成色、型号和方便交接的区域"></textarea></label>
            <button>发布求购</button></form></details>`:'<a class="button" href="#login">登录后发布求购</a>'}
        <form class="row" id="wanted-search"><label>搜索求购<input type="search" name="q" placeholder="输入物品名称"></label><button>搜索</button></form>
        <p class="muted">求购与回复公开可见，请勿发布手机号、学号等个人信息。</p><div id="results"></div>`;
    await loadWants();
}
async function loadWants(page=1){
    const form=document.querySelector('#wanted-search');
    const d=await api('wants?'+new URLSearchParams({q:form.elements.q.value,page}));
    if(!form.isConnected)return;
    form.dataset.page=d.page;
    document.querySelector('#results').innerHTML=d.wants.map(w=>`<article class="panel">
        <div class="section-title"><h2>${esc(w.title)}</h2><strong class="price">预算 ¥${money(w.budget)}</strong></div>
        <small>${esc(w.name)} · ${date(w.created)}</small><p class="details">${esc(w.body)}</p>
        ${w.replies.map(r=>`<div class="msg"><strong>${esc(r.name)}${r.author===w.owner?' · 发布者':''}</strong>　${esc(r.body)}</div>`).join('')}
        ${me?`<form class="row" data-want="${w.id}"><label>公开回复<input name="body" required maxlength="500"></label><button>回复</button></form>`:''}
        ${me?.id===w.owner||me?.role==='admin'?button('close_want','关闭求购',w.id):''}
        </article>`).join('')+pager(d,'wants')||'<p class="empty">没有匹配的求购，可以试试其他关键词。</p>';
}

function negotiate(p){
    if(!me||me.id===p.seller||p.status!=='在售'||p.frozen)return '';
    return `<form id="offer" class="row"><label>我的出价（元）<input type="number" required name="amount" min="0.01" max="${money(p.price-1)}" step="0.01"></label>
        <button>发送报价</button></form><small>新报价会替换旧报价。卖家接受后按议定价下单，下单前不占用商品。</small>`;
}

function showOffers(data){
    const p=currentProduct;
    const seller=me.id===p.seller;
    const accepted=data.find(o=>o.status==='已接受');
    const order=main.querySelector('[data-action=order]');
    if(order){
        order.dataset.price=accepted?.amount??p.price;
        order.textContent=(accepted?'按议定价':'下单')+' ¥'+money(order.dataset.price);
    }
    document.querySelector('#offers').innerHTML=data.map(o=>`<div class="msg">
        <strong>${seller?esc(o.name)+' #'+o.buyer:'我的报价'} · ¥${money(o.amount)}</strong>　${esc(o.status)}
        ${seller&&o.status==='待回复'?`<div class="actions">
        ${button('decide_offer','接受报价',o.id,'','data-approve="1"')}
        ${button('decide_offer','拒绝',o.id)}</div>`:''}</div>`).join('');
}

main.addEventListener('submit', async event=>{
    const f=event.target;
    if(!['offer','post_want','wanted-search'].includes(f.id)&&!f.dataset.want)return;
    event.preventDefault();
    event.stopPropagation();
    const data=Object.fromEntries(new FormData(f));
    const submit=f.querySelector('button');
    submit.disabled=true;
    try{
        if(f.id==='wanted-search')return await loadWants();
        if(f.id==='offer'){
            const id=currentProduct.id;
            await api('offer',{...data,id});
            f.reset();
            await messages(id);
            toast('报价已发送');
        }else if(f.dataset.want){
            await api('reply_want',{...data,id:Number(f.dataset.want)});
            await loadWants(Number(document.querySelector('#wanted-search').dataset.page));
        }else{
            await api('post_want',data);
            await wants();
            toast('求购已发布');
        }
    }catch(err){toast(err.message)}
    finally{submit.disabled=false}
});
