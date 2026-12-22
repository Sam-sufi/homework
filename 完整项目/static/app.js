async function route(){
    clearInterval(timer);timer=null;document.querySelector('#handoff,#report-decision')?.closest('dialog').close();
    try{
        const [page,id]=location.hash.slice(1).split('/');
        const routes={market,wants,detail:()=>detail(Number(id)),login,publish,mine,orders,admin,seller:()=>sellerPage(Number(id)),review:()=>reviewPage(Number(id))};
        await (routes[page||'market']||market)();
        refreshBadges().catch(()=>{});
    }catch(e){
        main.innerHTML=`<div class="panel"><h1>暂时无法打开</h1><p>${esc(e.message)}</p><a class="button" href="#market">返回集市</a></div>`;
    }
}
async function readImages(files){
    const list=files?[...files]:[];
    if(list.length>3)throw new Error('最多上传3张图片');const out=[];
    for(const file of list){
        if(!['image/png','image/jpeg'].includes(file.type))throw new Error('仅支持PNG或JPEG图片');
        if(file.size>5*1024*1024)throw new Error('单张图片不得超过5MB');
        out.push(await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('图片读取失败'));reader.readAsDataURL(file)}));
    }
    return out;
}

document.addEventListener('submit',async e=>{
    e.preventDefault();const f=e.target,submit=e.submitter||f.querySelector('button');if(submit)submit.disabled=true;
    try{
        if(f.id==='search')await search();
        else if(f.id==='stats'){
            const d=Object.fromEntries(new FormData(f));if(d.start&&d.end&&d.start>d.end)throw new Error('开始日期不能晚于结束日期');adminStart=d.start;adminEnd=d.end;await admin();
        }else if(f.id==='login'){
            await api('login',Object.fromEntries(new FormData(f)));await session();location.hash='market';await route();
        }else if(f.id==='register'){
            toast((await api('register',Object.fromEntries(new FormData(f)))).message);
        }else if(f.id==='publish'){
            const d={...Object.fromEntries(new FormData(f)),...f.photos};delete d.selectedPhoto;

            if(editing)d.id=editing;await api(editing?'edit':'publish',d);editing=0;toast('提交成功，管理员审核后上架');location.hash='mine';
        }else if(f.id==='message'){
            const d=Object.fromEntries(new FormData(f));await api('message',{...d,id:Number(f.dataset.id),receiver:Number(d.receiver)});f.elements.body.value='';await messages(Number(f.dataset.id));
        }else if(f.id==='reviewform'){
            const fd=new FormData(f),data={id:Number(f.dataset.id),rating:Number(f.elements.rating.value),body:fd.get('body'),tags:fd.getAll('tags')};data.images=await readImages(f.elements.images.files);await api('review',data);toast('评价已提交');location.hash='orders';await route();
        }else if(f.id==='appendform'){
            await api('append_review',{id:Number(f.dataset.id),body:f.elements.body.value});toast('补充内容已追加');await route();
        }else if(f.id==='replyform'){
            await api('reply_review',{id:Number(f.dataset.id),body:f.elements.body.value});toast('回复已保存');await route();
        }
    }catch(err){toast(err.message)}finally{if(submit)submit.disabled=false}
});
document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.demo){const pair={seller:['20260001','Seller123!'],buyer:['20260002','Buyer123!'],admin:['admin','Admin123!']}[b.dataset.demo];const f=document.querySelector('#login');f.elements.student.value=pair[0];f.elements.password.value=pair[1];return}
    if(b.dataset.tab){adminTab=b.dataset.tab;await admin().catch(err=>toast(err.message));return}
    if(b.dataset.sellerTab){sellerTab=b.dataset.sellerTab;renderSellerPage();return}
    if(b.dataset.action==='filter_tag'){reviewTag=b.dataset.tag||'';renderReviews();return}
    if(b.dataset.action==='seller_filter_tag'){sellerReviewTag=b.dataset.tag||'';renderSellerPage();return}
    const action=b.dataset.action;if(!action)return;if(!auth())return;const d={id:Number(b.dataset.id||0)};
    if(action==='favorite') d.desired=b.dataset.desired==='true';
    try{
        if(action==='logout'){await api(action,{});await session();location.hash='market';await route();return}
        if(action==='history'){const r=await api('order_history?id='+d.id);alert('撤回历史：\n'+(r.confirmations.map(x=>'用户 '+x.user_id+' 原确认 '+date(x.confirmed)+'；撤回 '+date(x.revoked)+'；'+x.reason).join('\n')||'暂无撤回记录'));return}
        if(action==='edit_form'){const result=await api('product?id='+d.id);publish();photoEditor(result.product.images);editing=d.id;const form=document.querySelector('#publish');for(const k of ['title','description','category','condition'])form.elements[k].value=result.product[k];form.elements.price.value=result.product.price/100;window.scrollTo(0,0);return}
        if(action==='delete_reply'){if(!confirm('删除后回复会彻底消失，确认删除？'))return;await api(action,d);toast('回复已删除');await route();return}
        if(action==='handle_report'){reportDialog(d.id,b.dataset.approve==='1');return}
        if(action==='accept'){acceptDialog(orderPage.find(o=>o.id===d.id));return}
        if(action==='contact'){document.querySelector('#talk').scrollIntoView({block:'center'});document.querySelector('#message [name=body]').focus({preventScroll:true});return}
        if(action==='decide_offer'){d.approve=b.dataset.approve==='1';await api(action,d);await messages(currentProduct.id);return}
        if(action==='close_want'&&!confirm('关闭后这条求购将不再展示，确定关闭？'))return;
        if(action==='order'){
            d.expected_price=Number(b.dataset.price||currentProduct.price);
            if(!confirm('确认以 ¥'+money(d.expected_price)+' 下单并占用商品？'))return;
        }
        else if(['report','dispute','withdraw'].includes(action)){d.body=prompt('请填写具体原因（至少2字）');if(!d.body)return}
        else if(['hide_review','unhide_review','delete_review'].includes(action)){if(action==='delete_review'&&!confirm('硬删除后评价和图片会彻底移除，确认？'))return;d.reason=prompt(action==='hide_review'?'填写隐藏理由':'填写处理理由',action==='unhide_review'?'复核后恢复显示':'');if(!d.reason)return}
        else if(['review_product','freeze','unfreeze','ban','unban','handle_withdrawal','resolve'].includes(action)){d.reason=prompt(action==='resolve'?(b.dataset.complete==='1'?'判定交易成功，请填写交付证据与裁定依据（至少10字）':'取消交易，请填写取消原因（至少2字）。已冻结的商品仍需单独解冻。'):'填写处理 / 审核理由',action==='review_product'&&b.dataset.approve==='1'?'内容审核符合发布要求':'');if(!d.reason)return;d.approve=b.dataset.approve==='1';d.complete=b.dataset.complete==='1';d.days=7}
        else if(['cancel','confirm'].includes(action)&&!confirm({cancel:'确认关闭本订单并释放占用？',confirm:'确认已实际完成线下交付？'}[action]))return;
        b.disabled=true;await api(action,d);toast('操作成功');await route();
    }catch(err){toast(err.message)}finally{b.disabled=false}
});
document.addEventListener('change',e=>{
    if(e.target.id==='reviewstatus'){adminReviewStatus=e.target.value;admin().catch(err=>toast(err.message));return}
    if(e.target.id==='reviewtag'){adminReviewTag=e.target.value;admin().catch(err=>toast(err.message));return}
    if(e.target.name==='tags'){const checked=[...document.querySelectorAll('input[name="tags"]:checked')];if(checked.length>3){e.target.checked=false;toast('最多选择3个标签')}}
});
document.addEventListener('input',e=>{if(e.target.id==='rating'){const out=document.querySelector('#ratingval');if(out)out.textContent=Number(e.target.value).toFixed(1)}});
window.addEventListener('hashchange',route);
session().then(route).catch(e=>toast(e.message));
