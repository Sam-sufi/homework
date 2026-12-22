function photoEditor(images=[]){
    const input=document.querySelector('#photo'),form=input.form;
    let photos=[...images], cover=0;
    const preview=document.querySelector('#previews');
    function render(){
        form.photos={images:photos,cover};
        input.disabled=photos.length>=4;
        preview.innerHTML=photos.map((src,i)=>`<div>
            <img src="${esc(src)}" alt="照片 ${i+1}">
            <label><input type="radio" name="selectedPhoto" value="${i}" ${cover===i?'checked':''}>封面</label>
            <button type="button" class="secondary" data-remove="${i}">移除</button></div>`).join('');
    }
    preview.onchange=e=>{cover=Number(e.target.value);form.photos.cover=cover};
    preview.onclick=e=>{
        if(!e.target.hasAttribute('data-remove'))return;
        const index=Number(e.target.dataset.remove);
        photos.splice(index,1);
        if(cover===index)cover=0;
        else if(index<cover)cover--;
        render();
    };
    input.onchange=async()=>{
        const files=[...input.files];
        input.value='';
        const submit=form.querySelector('button:not([type=button])');
        submit.disabled=input.disabled=true;
        try{
            if(files.length+photos.length>4)throw Error('每件商品最多4张照片');
            const added=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{
                if(file.size>5*1024*1024||!['image/jpeg','image/png'].includes(file.type)){
                    reject(Error('请选择不超过5 MB的 PNG 或 JPEG 图片'));return;
                }
                const reader=new FileReader();
                reader.onload=()=>resolve(reader.result);
                reader.onerror=()=>reject(Error('照片读取失败，请重试'));
                reader.readAsDataURL(file);
            })));
            photos.push(...added);
        }catch(e){toast(e.message)}
        finally{submit.disabled=false;render()}
    };
    render();
}

function gallery(p){
    if(p.images.length<2)return art(p);
    return art(p)+`<div class="filmstrip">${p.images.map((src,i)=>`<button type="button" data-photo="${i}" aria-pressed="${i===0}">
        <img src="${esc(src)}" alt="查看照片 ${i+1}"></button>`).join('')}</div>`;
}
main.addEventListener('click',event=>{
    const pick=event.target.closest('[data-photo]');
    if(!pick)return;
    main.querySelector('.detail-art .thumb img').src=currentProduct.images[Number(pick.dataset.photo)];
    main.querySelectorAll('[data-photo]').forEach(el=>el.setAttribute('aria-pressed',String(el===pick)));
});
