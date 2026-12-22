async function admin(){
    if(!auth())return;const query=new URLSearchParams();if(adminStart)query.set('start',Math.floor(new Date(adminStart+'T00:00:00').getTime()/1000));if(adminEnd)query.set('end',Math.floor(new Date(adminEnd+'T23:59:59').getTime()/1000));const d=await api('admin?'+query);
    main.innerHTML=`<div class="section-title"><h1>校园运营后台</h1><small>审核有依据，处置可追溯</small></div><div class="stats">${[['发布物品',d.stats.products],['有效完成订单',d.stats.completed],['成交约定金额','¥ '+money(d.stats.amount)],['待处理举报',d.stats.reports],['评价总数',d.stats.reviews],['已隐藏评价',d.stats.hidden_reviews]].map(([k,v])=>`<div class="stat"><span class="muted">${k}</span><strong>${v}</strong></div>`).join('')}</div><form id="stats" class="filter"><label>开始日期<input name="start" type="date" value="${esc(adminStart)}"></label><label>结束日期<input name="end" type="date" value="${esc(adminEnd)}"></label><button>查询统计</button><a class="button secondary" href="/api/export?${query}">导出成交CSV</a></form><div class="tabs">${[['products','商品审核'],['users','用户治理'],['reports','举报处理'],['withdrawals','撤回审核'],['disputes','争议裁定'],['reviews','评价管理'],['audit','操作日志']].map(([k,v])=>`<button class="${k===adminTab?'active':'secondary'}" data-tab="${k}">${v}</button>`).join('')}</div><div id="admin-content"></div>`;
    renderAdmin(d);
    refreshBadges().catch(()=>{});
}
let adminData;
function renderAdmin(d,page=1){
    adminData=d;
    function pageButtons(items){
        const total=items.length;
        return pager({total,page,pages:Math.ceil(total/12)},'admin');
    }
    const el=document.querySelector('#admin-content');if(!el)return;
    if(adminTab==='reviews'){
        let reviews=d.reviews||[];
        if(adminReviewStatus==='visible')reviews=reviews.filter(r=>!r.hidden);
        if(adminReviewStatus==='hidden')reviews=reviews.filter(r=>!!r.hidden);
        if(adminReviewTag)reviews=reviews.filter(r=>(r.tags||[]).includes(adminReviewTag));
        const filters=`<div class="filter reviewfilter"><label>状态<select id="reviewstatus"><option value="all" ${adminReviewStatus==='all'?'selected':''}>全部</option><option value="visible" ${adminReviewStatus==='visible'?'selected':''}>显示中</option><option value="hidden" ${adminReviewStatus==='hidden'?'selected':''}>已隐藏</option></select></label><label>标签<select id="reviewtag"><option value="">全部标签</option>${REVIEW_TAGS.map(t=>`<option value="${esc(t)}" ${adminReviewTag===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label></div>`;
        el.innerHTML=filters+(reviews.length?reviews.slice((page-1)*12,page*12).map(r=>{
            const images=(r.images||[]).map(img=>`<a href="/api/review_image?id=${img.id}" target="_blank" rel="noopener"><img class="admin-thumb" src="/api/review_image?id=${img.id}" alt="评价图片" loading="lazy"></a>`).join('');
            const reply=r.reply?`<div class="reply"><div class="reply-head"><strong>卖家回复</strong><small>${date(r.reply.updated||r.reply.created)}</small></div><p>${esc(r.reply.body)}</p></div>`:'';
            return `<article class="panel admin-review"><div class="section-title"><h3>评价 #${r.id} · 订单 #${r.order_id}</h3><span class="badge ${r.hidden?'warn':''}">${r.hidden?'已隐藏':'显示中'}</span></div><p>${esc(r.product_title)} · 买家 ${esc(r.buyer_name)} · 卖家 ${esc(r.seller_name)} · ${ratingLine(r.rating)}</p><p class="muted">${esc(r.order_status)} · 评价人 ${esc(r.author_name)} · ${date(r.created)}</p><p class="review-body">${esc(r.body)}</p>${images?`<div class="review-images">${images}</div>`:''}${r.tags&&r.tags.length?`<div class="taglist">${r.tags.map(tagBadge).join('')}</div>`:''}${reply}${r.hidden?`<p class="warn-text">隐藏理由：${esc(r.hidden_reason)}</p>`:''}<div class="actions">${r.hidden?button('unhide_review','恢复显示',r.id):button('hide_review','隐藏',r.id)}${button('delete_review','硬删除',r.id,'danger')}</div></article>`;
        }).join(''):'<div class="empty">当前筛选条件下没有评价。</div>')+pageButtons(reviews);
        return;
    }
    const items=d[adminTab]||[];
    el.innerHTML=(items.length?items.slice((page-1)*12,page*12).map(o=>{
        let title='',body='',actions='';
        if(adminTab==='products'){
            title=`#${o.id} ${esc(o.title)}`;body=`${esc(o.seller_name)} · ${esc(o.status)}${o.frozen?' · 违规冻结':''} · ¥${money(o.price)}`;actions=(o.status==='待审核'?button('review_product','通过',o.id,'','data-approve="1"')+button('review_product','驳回',o.id,'secondary','data-approve="0"'):'')+button(o.frozen?'unfreeze':'freeze',o.frozen?'整改审核并解冻':'冻结',o.id);body+=`<p class="details">${esc(o.description)}</p>`;
        }else if(adminTab==='users'){
            title=`${esc(o.name)}（${esc(o.student)}）`;body=`${esc(o.role)} · ${o.banned_until>=253402300799?'永久封禁':o.banned_until>Date.now()/1000?'封禁至 '+date(o.banned_until):'正常'}`;actions=o.role==='admin'?'':(o.banned_until>Date.now()/1000?button('unban','解封',o.id):button('ban','封禁7天',o.id));
        }else if(adminTab==='reports'){
            title=`举报 #${o.id} · 商品 #${o.product}`;body=`${esc(o.status)} · ${esc(o.body)}${o.result?`<p><strong>处理结果</strong>　${esc(o.result)}</p>`:""}`;actions=`<a class="button secondary" href="#detail/${o.product}">查看商品</a>`;
            if(o.status==='待处理'){
                actions+=button('handle_report','通过举报',o.id,'','data-approve="1"')
                    +button('handle_report','驳回举报',o.id,'secondary','data-approve="0"');
                const item=d.products.find(p=>p.id===o.product);
                if(item&&!item.frozen)actions+=button('freeze','冻结商品',o.product,'secondary');
            }
        }else if(adminTab==='withdrawals'){
            title=`撤回申请 #${o.id} · 订单 #${o.order_id}`;body=`${esc(o.status)} · ${esc(o.body)}${o.result?`<p><strong>处理结果</strong>　${esc(o.result)}</p>`:""}`;actions=o.status==='待审核'?button('handle_withdrawal','批准并转争议',o.id,'','data-approve="1"')+button('handle_withdrawal','驳回',o.id,'secondary','data-approve="0"'):'';
        }else if(adminTab==='disputes'){
            title=`争议订单 #${o.id} · ${esc(o.title)}`;body=esc(o.note);actions=button('resolve','判定交易成功（商品已售出）',o.id,'','data-complete="1"')+button('resolve','取消交易（商品恢复在售）',o.id,'secondary','data-complete="0"');
        }else{
            title=`${esc(o.name)} · ${esc(o.action)} · #${o.target}`;body=`${date(o.created)}<p class="details">${esc(o.detail)}</p>`;
        }
        return `<article class="panel"><h3>${title}</h3><div>${body}</div><div class="actions">${actions}</div></article>`;
    }).join(''):'<div class="empty">当前没有需要处理的记录。</div>')+pageButtons(items);
}


function reportDialog(id,approve){
    const report=adminData.reports.find(r=>r.id===id);
    const item=adminData.products.find(p=>p.id===report.product);
    const dialog=document.createElement('dialog');
    dialog.setAttribute('aria-labelledby','decision-title');
    dialog.innerHTML=`<form id="report-decision" class="form">
        <h2 id="decision-title">${approve?'举报成立与违规处置':'驳回举报'}</h2>
        <div>商品 #${report.product} · ${esc(item?.title)}<br>举报原因　${esc(report.body)}</div>
        ${approve?`<fieldset><legend>处罚方式</legend>
            ${[['warn','仅警告卖家'],['freeze','冻结商品'],['ban7','冻结商品并封禁卖家7天'],
              ['ban30','冻结商品并封禁卖家30天'],['permanent','冻结商品并永久封禁卖家']]
                .map(([value,label])=>`<label><input type="radio" required name="penalty" value="${value}">${label}</label>`).join('')}
        </fieldset><small>冻结后商品不再公开，已有订单仍可履约。封禁结束后商品需单独解冻。</small>`:''}
        <label>${approve?'处理依据':'驳回理由'}<textarea name="reason" required minlength="2" maxlength="500"
            placeholder="${approve?'双方均会收到，请勿填写举报人身份信息':'请向举报人说明原因'}"></textarea></label>
        <div role="alert"></div>
        <div class="actions"><button type="button" class="secondary">取消</button><button>${approve?'确认处理':'确认驳回'}</button></div>
    </form>`;
    document.body.append(dialog);
    const form=dialog.querySelector('form');
    dialog.onclose=()=>dialog.remove();
    form.querySelector('button').onclick=()=>dialog.close();
    form.onsubmit=async event=>{
        event.preventDefault();
        event.stopPropagation();
        const data=Object.fromEntries(new FormData(form));
        if(data.penalty==='permanent'&&!confirm('确定冻结该商品并永久封禁卖家？账号不会自动解封。'))return;
        event.submitter.disabled=true;
        try{
            await api('handle_report',{...data,id,approve});
            dialog.close();
            toast(approve?'处罚已执行，已通知双方':'已驳回并通知举报人');
            await route();
        }catch(err){
            form.querySelector('[role=alert]').textContent=err.message;
        }finally{event.submitter.disabled=false}
    };
    dialog.showModal();
}
