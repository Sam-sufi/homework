function login(){main.innerHTML=`<div class="panel narrow"><span class="eyebrow">WELCOME BACK</span><h1>欢迎来到校园拾集</h1><p class="muted">使用校园学号登录。注册采用本地校园身份演示适配。</p><form id="login" class="form"><label>学号 / 管理账号<input name="student" required autocomplete="username"></label><label>密码<input name="password" type="password" required autocomplete="current-password"></label><button>登录</button></form><div class="tabs"><button class="secondary" data-demo="seller">卖家演示账号</button><button class="secondary" data-demo="buyer">买家演示账号</button><button class="secondary" data-demo="admin">管理员演示账号</button></div><details><summary>没有账号？注册校园用户</summary><form id="register" class="form"><label>学号（8—12位数字）<input name="student" pattern="[0-9]{8,12}" required></label><label>昵称<input name="name" minlength="2" maxlength="20" required></label><label>密码（至少8位，含大小写字母及数字）<input name="password" type="password" minlength="8" required></label><button>注册</button></form></details></div>`}
function publish(){if(!auth())return;editing=0;main.innerHTML=`<div class="panel narrow"><span class="eyebrow">GIVE IT A NEW STORY</span><h1>发布你的闲置</h1><p class="muted">信息越清楚，越容易遇到需要它的人。提交后由管理员审核。</p><form id="publish" class="form"><label>物品名称<input name="title" minlength="2" maxlength="50" required></label><label>分类<select name="category">${categories.map(c=>`<option>${c}</option>`).join('')}</select></label><label>成色<select name="condition"><option>九成新</option><option>八成新</option><option>七成新</option><option>全新未使用</option></select></label><label>价格（元）<input name="price" type="number" min="0.01" step="0.01" max="1000000" required></label><label>物品描述<textarea name="description" minlength="10" maxlength="1000" required placeholder="介绍使用情况、配件与交接区域，至少10字"></textarea></label><label>物品照片（可选，最多4张，单张不超过5 MB）<input id="photo" multiple type="file" accept="image/png,image/jpeg"></label><div id="previews"></div><p class="muted">禁止发布违法违规物品、危险品及学校禁止交易物品。</p><button>提交审核</button></form></div>`;photoEditor();}
function noticeRow(n){
    const jump=n.body.startsWith('有新订单')?'<a class="button secondary" href="#orders">去接单 →</a>'
        :n.body.startsWith('求购《')?'<a class="button secondary" href="#wants">查看求购 →</a>'
        :n.product&&n.accessible
        ? `<a class="button secondary" href="#detail/${n.product}">查看商品 →</a>`
        : n.product?'<small>商品暂不可见</small>':'';
    return `<div class="notice-row ${n.seen?'':'unread'}" data-notice="${n.id}">
        <button class="notice-text" type="button" aria-pressed="false">
        <span class="notice-state">${n.seen?'已读':'未读'}</span> ${esc(n.body)}
        <small>${esc(n.product_title||'')} · ${date(n.created)}</small></button>${jump}</div>`;
}
function badge(node,count,label){
    if(!node)return;
    node.querySelector('.count-dot')?.remove();
    if(count){
        const dot=document.createElement('span');
        dot.className='count-dot';
        dot.textContent=count>99?'99+':count;
        dot.setAttribute('aria-label',count+label);
        node.append(dot);
    }
}
async function refreshBadges(){
    const user=me;
    const data=user?await api('badges'):{unread:0,pending:{}};
    if(user!==me)return;
    badge(document.querySelector('nav a[href="#mine"]'),data.unread,'条未读');
    badge(document.querySelector('#adminlink'),Object.values(data.pending).reduce((a,b)=>a+b,0),'项待处理');
    for(const [key,count] of Object.entries(data.pending)){
        badge(document.querySelector('[data-tab="'+key+'"]'),count,'项待处理');
    }
}
main.addEventListener('click',async event=>{
    const row=event.target.closest('[data-notice]');
    if(!row)return;
    const link=event.target.closest('a');
    if(link)event.preventDefault();
    for(const item of main.querySelectorAll('[data-notice]')){
        item.classList.toggle('selected',item===row);
        item.querySelector('button').setAttribute('aria-pressed',String(item===row));
    }
    try{
        if(row.classList.contains('unread')){
            await api('read_notices',{id:Number(row.dataset.notice)});
            row.classList.remove('unread');
            row.querySelector('.notice-state').textContent='已读';
            refreshBadges().catch(()=>{});
        }
        if(link)location.hash=link.hash;
    }catch(e){toast(e.message)}
});
setInterval(()=>{if(me&&!document.hidden)refreshBadges().catch(()=>{})},10000);
async function mine(){if(!auth())return;const d=await api('mine');main.innerHTML=`<div class="section-title"><h1>${esc(me.name)} 的校园空间</h1><div class="actions"><span class="badge">校园用户 ID ${me.id}</span><a class="button secondary" href="#seller/${me.id}">我的商家主页</a></div></div><div class="panel"><h2>站内通知</h2>${button('read_notices','全部已读',0)}${d.notices.map(noticeRow).join('')||'<p class="muted">暂无通知</p>'}</div><div class="section-title"><h2>我发布的物品</h2><a class="button" href="#publish">发布闲置</a></div>${cards(d.products)}<h2>我的收藏</h2>${cards(d.favorites)}`}
