/* 无框架前端；所有写操作通过服务端权限、事务及CSRF验证。 */
let me=null,csrf='',timer=null,editing=0,currentProduct=null,currentReviews=[],currentTagCounts=[],reviewTag='',sellerData=null,sellerTab='active',sellerReviewTag='',adminTab='products',adminStart='',adminEnd='',adminReviewStatus='all',adminReviewTag='';
const main=document.querySelector('#main');
const REVIEW_TAGS=['物美价廉','外观好看','描述相符','成色很新','描述不符','成色一般','沟通顺畅','交付准时','沟通不畅','交付迟到'];
const NEGATIVE_TAGS=new Set(['描述不符','成色一般','沟通不畅','交付迟到']);
const categories=['教材书籍','数码电器','宿舍生活','运动出行','其他闲置'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=x=>(Number(x)/100).toFixed(2);
const date=x=>x?new Date(x*1000).toLocaleString('zh-CN'):'—';
function toast(s){const el=document.querySelector('#toast');el.textContent=s;el.className='show';setTimeout(()=>el.className='',4500)}
async function api(path,data){const r=await fetch('/api/'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{},body:data?JSON.stringify(data):undefined});const j=await r.json();if(!r.ok)throw new Error(j.error||'请求失败');return j}
async function session(){const d=await api('me');me=d.user;csrf=d.csrf;document.querySelector('#account').innerHTML=me?`<span>${esc(me.name)}</span><button class="secondary" data-action="logout">退出</button>`:'<a class="button secondary" href="#login">登录 / 注册</a>';document.querySelector('#adminlink').hidden=me?.role!=='admin'}
function auth(){if(!me){location.hash='login';return false}return true}
const icon=cat=>`<svg aria-hidden="true" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3">${cat==='教材书籍'?'<path fill="#fff9e9" d="M27 19h55v83H27z"/><path d="M35 19v83M46 40h25M46 50h22M46 79h18"/>':cat==='运动出行'?'<circle cx="30" cy="83" r="21"/><circle cx="92" cy="83" r="21"/><path d="m30 83 25-37 17 37H30l51-38 11 38M47 44h18M77 30h14"/>':cat==='数码电器'?'<path fill="#f9fbf8" d="M27 31h66v49H27z"/><path d="M60 80v17M38 98h44M39 43h43M39 52h26"/>':'<path fill="#faf9f1" d="m22 40 38-15 38 15v52l-38 14-38-14z"/><path d="m22 40 38 14 38-14M60 54v52M42 33l38 15"/>'}</svg>`;
function art(p){return `<div class="thumb t${p.id%4}">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy">`:icon(p.category)}</div>`}
function ratingLine(rating,count,compact=false){
    if(rating===null||rating===undefined||Number.isNaN(Number(rating)))return '<span class="muted">暂无评分</span>';
    const n=Number(rating);
    return `<span class="ratingline"><progress class="ratingbar" max="5" value="${n}" aria-label="${n.toFixed(1)} 分"></progress><strong>${n.toFixed(1)}</strong>${count!==undefined&&count!==null?`<small>${compact?'('+count+')':'（'+count+' 条评价）'}</small>`:''}</span>`;
}
function tagBadge(tag){
    const negative=NEGATIVE_TAGS.has(tag);
    return `<span class="tag ${negative?'neg':''}">${esc(tag)}</span>`;
}
function reviewTagChips(counts,selected,action='filter_tag'){
    if(!counts||!counts.length)return '';
    return `<div class="tagfilter"><button type="button" class="tag ${selected?'':'active'}" data-action="${action}" data-tag="">全部</button>${counts.map(x=>`<button type="button" class="tag ${NEGATIVE_TAGS.has(x.tag)?'neg':''} ${selected===x.tag?'active':''}" data-action="${action}" data-tag="${esc(x.tag)}">${esc(x.tag)} <small>${x.count}</small></button>`).join('')}</div>`;
}
function reviewImages(images){
    if(!images||!images.length)return '';
    return `<div class="review-images">${images.map(img=>`<a href="/api/review_image?id=${img.id}" target="_blank" rel="noopener"><img src="/api/review_image?id=${img.id}" alt="评价图片" loading="lazy"></a>`).join('')}</div>`;
}
function reviewCard(r,product,showActions=true){
    const seller=product?Number(product.seller):0;
    const canAppend=showActions&&me&&me.id===r.author;
    const canReply=showActions&&me&&me.id===seller;
    const updated=r.updated&&r.created&&r.updated>r.created?`<small>最后更新 ${date(r.updated)}</small>`:'';
    const reply=r.reply?`<div class="reply"><div class="reply-head"><strong>卖家回复</strong><small>${date(r.reply.updated||r.reply.created)}</small></div><p>${esc(r.reply.body)}</p></div>`:'';
    const actions=canAppend||canReply?`<div class="review-actions">${canAppend?`<a class="button secondary small" href="#review/${r.order_id}">补充评价</a>`:''}${canReply?`<a class="button secondary small" href="#review/${r.order_id}">${r.reply?'修改回复':'回复评价'}</a>`:''}</div>`:'';
    const context=r.product_title?`<div class="review-context">${r.product_public?`<a href="#detail/${r.product_id}">${esc(r.product_title)}</a>`:`<span>${esc(r.product_title)}</span>`}<small>成交 ${date(r.completed)}</small></div>`:'';
    return `<article class="review">${context}<div class="review-head"><div><strong>${esc(r.author_name||'买家')}</strong><span class="badge">买家</span></div><div class="review-meta">${date(r.created)} ${updated}</div></div><div class="review-rating">${ratingLine(r.rating)}</div><p class="review-body">${esc(r.body)}</p>${reviewImages(r.images)}${r.tags&&r.tags.length?`<div class="taglist">${r.tags.map(tagBadge).join('')}</div>`:''}${reply}${actions}</article>`;
}
function cards(items){
    const list=items||[];
    return list.length?`<div class="grid">${list.map(p=>`<a class="card" href="#detail/${p.id}">${art(p)}<div class="cardbody"><span class="badge ${p.status!=='在售'?'warn':''}">${esc(p.frozen?'违规冻结':p.status)} · ${esc(p.condition)}</span><h3>${esc(p.title)}</h3><div class="price"><small>¥</small> ${money(p.price)}</div><div class="seller"><span><span class="avatar">${esc((p.seller_name||'校')[0])}</span>${esc(p.seller_name||'校园同学')}</span><span class="card-rating">${ratingLine(p.rating,p.rating_count,true)}</span></div></div></a>`).join('')}</div>`:'<div class="empty">这里还没有物品，换个条件看看。</div>';
}
function button(action,label,id,cls='secondary',extra=''){return `<button class="${cls}" data-action="${action}" data-id="${id}" ${extra}>${label}</button>`}
