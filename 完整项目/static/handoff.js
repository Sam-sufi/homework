const apartments = ['北区学生公寓','甬江公寓','西区公寓','东区公寓'];
const campuses = ['北校区','东校区','西校区'];
const buildingNumbers = Array.from({length:10},(_,i)=> (i+1)+'号楼');
const gates = ['东门','西门','南门','北门'];
const locationsByArea = new Map([
    ...apartments.map(name=>[name,buildingNumbers]),
    ...campuses.map(name=>[name,gates])
]);
function localMinute(ms){
    const t=new Date(ms);
    return new Date(ms-t.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

function acceptDialog(order){
    const dialog=document.createElement('dialog');
    dialog.setAttribute('aria-labelledby','handoff-title');
    const latest=localMinute((order.created+72*3600)*1000);
    dialog.innerHTML=`<form class="form" id="handoff">
        <h2 id="handoff-title">确认接单</h2>
        <div>${esc(order.title)} · ¥${money(order.price)}<br>买家　${esc(order.buyer_name)}</div>
        <label>交付时间<input required type="datetime-local" name="meeting"
            min="${localMinute(Date.now()+60000)}" max="${latest}" value="${localMinute(Date.now()+3600000)}"></label>
        <small>最晚交付时间为 ${latest.replace('T',' ')}</small>
        <div class="place-fields">
            <label>交付区域<select name="area" required><option value="">请选择区域</option>
                ${[...locationsByArea.keys(),'自定义'].map(a=>`<option>${a}</option>`).join('')}</select></label>
            <label id="branch-label"><span>楼号或校门</span><select name="branch" required disabled><option>请先选择区域</option></select></label>
            <label id="other-label" hidden>具体地点<input name="other" minlength="2" maxlength="100" placeholder="例如图书馆正门"></label>
        </div>
        <div role="alert"></div>
        <div class="actions"><button type="button" class="secondary">取消</button><button>确认接单</button></div>
    </form>`;
    document.body.append(dialog);
    const form=dialog.querySelector('form');
    const {area,branch,other,meeting}=form.elements;
    area.onchange=()=>{
        const custom=area.value==='自定义';
        other.required=custom;
        branch.disabled=custom||!area.value;
        branch.parentElement.hidden=custom;
        other.parentElement.hidden=!custom;
        const label=apartments.includes(area.value)?'楼号':'校门';
        branch.previousElementSibling.textContent=label;
        branch.replaceChildren(new Option('请选择'+label,''),...(locationsByArea.get(area.value)||[]).map(v=>new Option(v,v)));
    };
    dialog.onclose=()=>dialog.remove();
    form.querySelector('button').onclick=()=>dialog.close();
    form.onsubmit=async event=>{
        event.preventDefault();
        event.stopPropagation();
        const place=area.value==='自定义'?other.value.trim():area.value+branch.value;
        event.submitter.disabled=true;
        try{
            await api('accept',{id:order.id,place,meeting:meeting.value});
            dialog.close();
            toast('已接单，交付安排已通知买家');
            await route();
        }catch(error){
            form.querySelector('[role=alert]').textContent=error.message;
        }finally{event.submitter.disabled=false}
    };
    dialog.showModal();
}
