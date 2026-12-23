const $ = (s, root=document) => root.querySelector(s);
const state = {page:'overview', categories:[], products:[], orders:[], offers:[], customers:[], offset:0};
const titles = {overview:'الإحصائيات',orders:'الطلبات',products:'المنتجات',categories:'الأقسام',offers:'العروض',customers:'العملاء',reports:'التقارير',settings:'الإعدادات'};
const money = n => new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2}).format(Number(n)||0)+' ج.م';
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = async (path, options={}) => {
 const headers = new Headers(options.headers||{});
 if (!(options.body instanceof Blob) && options.body!==undefined) headers.set('content-type','application/json');
 if (options.method && !['GET','HEAD'].includes(options.method)) headers.set('x-requested-with','abumalek');
 const res = await fetch('/api'+path,{...options,headers,credentials:'same-origin'});
 const data = await res.json().catch(()=>({ok:false,error:'استجابة غير مفهومة'}));
 if (!res.ok || data.ok===false) throw new Error(data.error||'حدث خطأ');
 return data;
};
function toast(msg, bad=false){const el=$('#adminToast'); if(!el)return; el.textContent=msg; el.classList.add('show'); el.style.borderColor=bad?'#b84b42':'#c5a85c'; setTimeout(()=>el.classList.remove('show'),2800);}
function shell(html){$('#pageContent').innerHTML=html;}
function table(headers, rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';}
function empty(t){return '<div class="loading-card">'+t+'</div>';}
async function enter(){
 $('#loginScreen').classList.add('hidden'); $('#adminApp').classList.remove('hidden');
 await loadPage(state.page);
}
async function loadPage(page){
 state.page=page; $('#pageTitle').textContent=titles[page]||'الإدارة';
 document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
 shell(empty('جاري تحميل البيانات...'));
 try{
  if(page==='overview') await overview();
  if(page==='orders') await orders();
  if(page==='products') await products();
  if(page==='categories') await categories();
  if(page==='offers') await offers();
  if(page==='customers') await customers();
  if(page==='reports') await reports();
  if(page==='settings') await settings();
 }catch(e){shell('<div class="form-error">'+esc(e.message)+'</div>');toast(e.message,true);}
}
async function overview(){
 const {stats:s}=await api('/admin/stats');
 const cards=[['إجمالي الطلبات',s.orders_total],['طلبات جديدة',s.orders_new],['إجمالي المبيعات',money(s.sales_total)],['مبيعات تم تسليمها',money(s.sales_delivered)],['المنتجات',s.products_total],['العملاء',s.customers_total]];
 shell('<div class="stats-grid">'+cards.map(([a,b])=>'<article class="stat-card"><span>'+a+'</span><strong>'+b+'</strong></article>').join('')+'</div><div class="section-card"><h2>ملخص المتجر</h2><p>تابع الطلبات والمنتجات والمبيعات من لوحة واحدة.</p><button class="primary-btn" data-go="orders">عرض الطلبات</button></div>');
}
async function orders(){
 const d=await api('/admin/orders?limit=100'); state.orders=d.orders||[];
 const rows=state.orders.map(o=>'<tr><td>'+esc(o.order_no)+'</td><td>'+esc(o.customer_name)+'</td><td>'+esc(o.phone)+'</td><td>'+esc(o.status_label)+'</td><td>'+money(o.total)+'</td><td><button class="small-btn" data-order="'+o.id+'">التفاصيل</button></td></tr>').join('');
 shell('<div class="page-tools"><h2>إدارة الطلبات</h2><button class="outline-btn" data-refresh>تحديث</button></div>'+(rows?table(['رقم الطلب','العميل','الهاتف','الحالة','الإجمالي',''],rows):empty('لا توجد طلبات حتى الآن')));
}
async function categories(){
 const d=await api('/admin/categories'); state.categories=d.categories||[];
 const rows=state.categories.map(c=>'<tr><td>'+esc(c.name)+'</td><td>'+(c.is_active?'نشط':'مخفي')+'</td><td>'+c.products_count+'</td><td><button class="small-btn" data-edit-cat="'+c.id+'">تعديل</button> <button class="danger-btn" data-del-cat="'+c.id+'">حذف</button></td></tr>').join('');
 shell('<div class="page-tools"><h2>الأقسام</h2><button class="primary-btn" data-add-cat>إضافة قسم جديد</button></div>'+(rows?table(['اسم القسم','الحالة','المنتجات','الإجراءات'],rows):empty('لا توجد أقسام')));
}
async function products(){
 const [d,c]=await Promise.all([api('/admin/products?limit=200'),api('/admin/categories')]); state.products=d.products||[]; state.categories=c.categories||[];
 const rows=state.products.map(p=>'<tr><td>'+(p.image_url?'<img class="thumb" src="'+p.image_url+'">':'—')+'</td><td>'+esc(p.name)+'</td><td>'+esc(p.category_name||'بدون قسم')+'</td><td>'+money(p.unit_price)+' / '+esc(p.unit_label)+'</td><td>'+(p.available?'متاح':'غير متاح')+'</td><td><button class="small-btn" data-edit-product="'+p.id+'">تعديل</button> <button class="danger-btn" data-del-product="'+p.id+'">حذف</button></td></tr>').join('');
 shell('<div class="page-tools"><h2>المنتجات</h2><button class="primary-btn" data-add-product>إضافة منتج</button></div>'+(rows?table(['الصورة','المنتج','القسم','السعر','التوفر','الإجراءات'],rows):empty('ابدأ بإضافة أول منتج للمتجر')));
}
async function offers(){
 const [d,p]=await Promise.all([api('/admin/offers'),api('/admin/products?limit=200')]); state.offers=d.offers||[]; state.products=p.products||[];
 const rows=state.offers.map(o=>'<tr><td>'+esc(o.product_name)+'</td><td>'+money(o.regular_price)+'</td><td>'+money(o.offer_price)+'</td><td>'+(o.running?'فعال':o.is_active?'مجدول/منتهي':'متوقف')+'</td><td><button class="small-btn" data-toggle-offer="'+o.id+'" data-active="'+(!o.is_active)+'">'+(o.is_active?'إيقاف':'تفعيل')+'</button> <button class="danger-btn" data-del-offer="'+o.id+'">حذف</button></td></tr>').join('');
 shell('<div class="page-tools"><h2>العروض الخاصة</h2><button class="primary-btn" data-add-offer>إنشاء عرض</button></div>'+(rows?table(['المنتج','السعر الأصلي','سعر العرض','الحالة','الإجراءات'],rows):empty('لا توجد عروض')));
}
async function customers(){
 const d=await api('/admin/customers?limit=200'); state.customers=d.customers||[];
 const rows=state.customers.map(c=>'<tr><td>'+esc(c.name)+'</td><td>'+esc(c.phone)+'</td><td>'+esc(c.address||'')+'</td><td>'+c.orders_count+'</td><td>'+money(c.total_spent)+'</td></tr>').join('');
 shell('<h2>العملاء</h2>'+(rows?table(['الاسم','الهاتف','العنوان','الطلبات','إجمالي المشتريات'],rows):empty('لا يوجد عملاء حتى الآن')));
}
async function reports(){
 const d=await api('/admin/reports');
 const daily=(d.daily||[]).slice(-7).map(x=>'<tr><td>'+esc(x.day)+'</td><td>'+x.orders+'</td><td>'+money(x.sales)+'</td></tr>').join('');
 const top=(d.top_products||[]).map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+x.quantity+' '+esc(x.unit_label)+'</td><td>'+money(x.revenue)+'</td></tr>').join('');
 shell('<h2>التقارير</h2><div class="section-card"><h3>آخر 7 أيام</h3>'+table(['اليوم','الطلبات','المبيعات'],daily)+'</div><div class="section-card"><h3>أفضل المنتجات</h3>'+(top?table(['المنتج','الكمية','الإيراد'],top):empty('لا توجد بيانات كافية'))+'</div>');
}
async function settings(){
 const {settings:s}=await api('/admin/settings');
 const fields=[['store_name','اسم المتجر'],['store_tagline','الوصف المختصر'],['phone','رقم الهاتف'],['whatsapp','واتساب'],['address','العنوان'],['description','وصف المتجر'],['welcome_message','رسالة الترحيب'],['delivery_fee','رسوم التوصيل'],['free_delivery_min','حد التوصيل المجاني'],['instapay_details','بيانات إنستاباي'],['cash_transfer_details','رقم محفظة فودافون كاش']];
 const controls=fields.map(([k,label])=>'<label class="field-label">'+label+'<input name="'+k+'" value="'+esc(s[k]||'')+'" '+(['description','welcome_message','instapay_details','cash_transfer_details'].includes(k)?'':'')+'></label>').join('');
 shell('<h2>إعدادات المتجر</h2><form id="settingsForm" class="form-grid">'+controls+'<label class="field-label">صورة الواجهة الرئيسية<input type="file" id="heroFile" accept="image/*"></label><label class="field-label">الشعار<input type="file" id="logoFile" accept="image/*"></label><label class="check-field"><input type="checkbox" name="cod_enabled" '+(s.cod_enabled==='1'?'checked':'')+'> الدفع عند الاستلام</label><label class="check-field"><input type="checkbox" name="instapay_enabled" '+(s.instapay_enabled==='1'?'checked':'')+'> تفعيل إنستاباي</label><label class="check-field"><input type="checkbox" name="cash_transfer_enabled" '+(s.cash_transfer_enabled==='1'?'checked':'')+'> تفعيل التحويل الكاش</label><button class="primary-btn">حفظ الإعدادات</button></form>');
}
function showForm(title,fields,values={},onSave,imageKind='product'){
 const preview=values.image_url?'<img class="edit-image-preview" src="'+esc(values.image_url)+'" alt="الصورة الحالية">':'';
 const content='<div class="modal-heading"><h2>'+title+'</h2><button type="button" class="modal-close" id="modalClose" aria-label="إغلاق">×</button></div><form id="editForm" class="form-grid">'+fields.map(f=>{const [k,label,type='text',opts]=f;let input=type==='select'?'<select name="'+k+'">'+opts.map(o=>'<option value="'+esc(o.value)+'" '+(String(values[k]??'')===String(o.value)?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select>':type==='textarea'?'<textarea name="'+k+'">'+esc(values[k]||'')+'</textarea>':type==='checkbox'?'<input type="checkbox" name="'+k+'" '+(values[k]?'checked':'')+'>':'<input name="'+k+'" type="'+type+'" value="'+esc(values[k]??'')+'" '+(f[4]?'required':'')+'>';return '<label class="field-label">'+label+input+'</label>';}).join('')+'<input type="hidden" name="image_media_id" id="editImageId" value="'+esc(values.image_media_id||'')+'"><label class="field-label">صورة '+(imageKind==='category'?'القسم':'المنتج')+' (اختياري)'+preview+'<input type="file" id="editImage" accept="image/jpeg,image/png,image/webp"></label><p class="form-hint">يمكنك ترك الصورة الحالية كما هي أو اختيار صورة جديدة.</p><button class="primary-btn" id="editSaveBtn">حفظ</button></form>';
 $('#modalContent').innerHTML=content; $('#modalBackdrop').classList.remove('hidden');
 $('#modalClose').onclick=()=>$('#modalBackdrop').classList.add('hidden');
 $('#editForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,data={};new FormData(form).forEach((v,k)=>data[k]=v);fields.filter(f=>f[2]==='checkbox').forEach(f=>data[f[0]]=$('[name="'+f[0]+'"]',form).checked);const save=$('#editSaveBtn');save.disabled=true;save.textContent='جارٍ الحفظ...';try{const file=$('#editImage').files[0];if(file){const uploaded=await upload(file,imageKind);data.image_media_id=uploaded.id;}await onSave(data);$('#modalBackdrop').classList.add('hidden');toast('تم الحفظ بنجاح');await loadPage(state.page);}catch(err){toast(err.message,true);save.disabled=false;save.textContent='حفظ';}};
}
async function upload(file,kind){
 if(!file)throw new Error('اختار صورة الأول');
 if(file.size>50*1024*1024)throw new Error('حجم الملف الأصلي أكبر من 50 ميجابايت');
 let source=null;
 try{
  if('createImageBitmap' in window){try{source=await createImageBitmap(file)}catch{}}
  if(!source){
   const objectUrl=URL.createObjectURL(file);
   try{const img=new Image();img.src=objectUrl;if(img.decode)await img.decode();else await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject});source=img;}
   finally{URL.revokeObjectURL(objectUrl);}
  }
 }catch(e){throw new Error('تعذر فتح الصورة على الجهاز. احفظها في تطبيق الصور ثم اخترها مرة أخرى.');}
 try{
  const w=source.width||source.naturalWidth,h=source.height||source.naturalHeight;
  if(!w||!h)throw new Error('أبعاد الصورة غير صحيحة');
  const maxBytes=1350*1024;
  let maxSide=Math.min(1800,Math.max(w,h)),blob=null,outWidth=0,outHeight=0;
  for(let attempt=0;attempt<18;attempt++){
   const scale=Math.min(1,maxSide/Math.max(w,h));
   outWidth=Math.max(1,Math.round(w*scale));outHeight=Math.max(1,Math.round(h*scale));
   const canvas=document.createElement('canvas');canvas.width=outWidth;canvas.height=outHeight;
   const ctx=canvas.getContext('2d');if(!ctx)throw new Error('تعذر تجهيز الصورة');
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,outWidth,outHeight);ctx.drawImage(source,0,0,outWidth,outHeight);
   const quality=[.82,.72,.62,.52,.42][Math.min(4,attempt%5)];
   const preferredType=attempt===0?'image/webp':'image/jpeg';
   blob=await new Promise(resolve=>canvas.toBlob(resolve,preferredType,quality));
   if(!blob)throw new Error('المتصفح لم يتمكن من ضغط الصورة');
   if(blob.type!=='image/webp'&&blob.type!=='image/jpeg'){
    blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
   }
   if(!blob||blob.type!=='image/jpeg'&&blob.type!=='image/webp')throw new Error('تعذر تجهيز الصورة بصيغة JPEG المدعومة');
   if(blob.size<=maxBytes)break;
   if(attempt%5===4)maxSide=Math.max(480,Math.floor(maxSide*.78));
  }
  if(!blob||blob.size>maxBytes)throw new Error('تعذر ضغط الصورة إلى الحجم المطلوب. جرّب صورة أصغر.');
  if(!['image/webp','image/jpeg'].includes(blob.type))throw new Error('صيغة الصورة الناتجة غير مدعومة');
  toast('تم تجهيز الصورة، جارٍ رفعها...');
  const res=await fetch('/api/admin/media?kind='+encodeURIComponent(kind)+'&w='+outWidth+'&h='+outHeight,{method:'POST',body:blob,headers:{'content-type':blob.type,'x-requested-with':'abumalek'},credentials:'same-origin'});
  const d=await res.json().catch(()=>({ok:false,error:'استجابة الخادم غير مفهومة'}));
  if(!res.ok||!d.ok)throw new Error(d.error||('فشل رفع الصورة ('+res.status+')'));
  return d.media;
 }finally{source?.close?.();}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
 if(b.dataset.page){await loadPage(b.dataset.page);return;}
 if(b.dataset.go){await loadPage(b.dataset.go);return;}
 if(b.hasAttribute('data-refresh')){await loadPage(state.page);return;}
 if(b.hasAttribute('data-add-cat')){showForm('إضافة قسم',[['name','اسم القسم','text',null,true]],{},d=>api('/admin/categories',{method:'POST',body:JSON.stringify(d)}),'category');return;}
 if(b.dataset.editCat){const c=state.categories.find(x=>x.id==b.dataset.editCat);showForm('تعديل القسم',[['name','اسم القسم','text',null,true],['is_active','القسم نشط','checkbox']],{name:c.name,is_active:c.is_active,image_media_id:c.image_media_id,image_url:c.image_url},d=>api('/admin/categories/'+c.id,{method:'PUT',body:JSON.stringify(d)}),'category');return;}
 if(b.dataset.delCat){if(confirm('حذف هذا القسم؟'))await api('/admin/categories/'+b.dataset.delCat,{method:'DELETE'});await loadPage('categories');return;}
 if(b.hasAttribute('data-add-product')||b.dataset.editProduct){const p=state.products.find(x=>x.id==b.dataset.editProduct)||{};const cat=state.categories.filter(c=>c.kind!=='offers').map(c=>({value:c.id,label:c.name}));showForm(p.id?'تعديل المنتج':'إضافة منتج',[['name','اسم المنتج','text',null,true],['description','الوصف','textarea'],['price','السعر','number',null,true],['sell_unit','وحدة البيع','select',[{value:'kg',label:'كيلو'},{value:'piece',label:'قطعة'},{value:'pack',label:'عبوة'},{value:'carton',label:'كرتونة'}]],['category_id','القسم','select',[{value:'',label:'بدون قسم'},...cat]],['stock_quantity','الكمية المتاحة','number'],['track_stock','تتبع المخزون','checkbox'],['is_active','ظاهر بالمتجر','checkbox'],['is_available','متاح للبيع','checkbox'],['is_special','عرض خاص','checkbox']],{name:p.name,description:p.description,price:p.price,sell_unit:p.sell_unit||'kg',category_id:p.category_id||'',stock_quantity:p.stock||0,track_stock:p.track_stock,is_active:p.is_active??true,is_available:p.is_available??true,is_special:p.is_special_flag,image_media_id:p.image_media_id,image_url:p.image_url},d=>api('/admin/products'+(p.id?'/'+p.id:''),{method:p.id?'PUT':'POST',body:JSON.stringify(d)}),'product');return;}
 if(b.dataset.delProduct){if(confirm('حذف المنتج نهائيًا؟'))await api('/admin/products/'+b.dataset.delProduct,{method:'DELETE'});await loadPage('products');return;}
 if(b.hasAttribute('data-add-offer')){showForm('إنشاء عرض',[['product_id','المنتج','select',state.products.map(p=>({value:p.id,label:p.name}))],['title','عنوان العرض'],['offer_price','سعر العرض','number']],{},d=>api('/admin/offers',{method:'POST',body:JSON.stringify(d)}));return;}
 if(b.dataset.toggleOffer){await api('/admin/offers/'+b.dataset.toggleOffer,{method:'PATCH',body:JSON.stringify({is_active:b.dataset.active==='true'})});await loadPage('offers');return;}
 if(b.dataset.delOffer){if(confirm('حذف العرض؟'))await api('/admin/offers/'+b.dataset.delOffer,{method:'DELETE'});await loadPage('offers');return;}
 if(b.dataset.order){const {order:o}=await api('/admin/orders/'+b.dataset.order);const statuses=[['new','طلب جديد'],['reviewing','قيد المراجعة'],['preparing','جاري التجهيز'],['out_for_delivery','خرج للتوصيل'],['delivered','تم التسليم'],['cancelled','ملغي']];$('#modalContent').innerHTML='<h2>طلب '+esc(o.order_no)+'</h2><p>'+esc(o.customer_name)+' — '+esc(o.phone)+'</p><p>'+esc(o.address)+'</p><p>الإجمالي: '+money(o.total)+'</p><select id="orderStatus">'+statuses.map(([v,l])=>'<option value="'+v+'" '+(o.status===v?'selected':'')+'>'+l+'</option>').join('')+'</select><button class="primary-btn" id="saveOrderStatus">حفظ الحالة</button>';$('#modalBackdrop').classList.remove('hidden');$('#saveOrderStatus').onclick=async()=>{await api('/admin/orders/'+o.id+'/status',{method:'PATCH',body:JSON.stringify({status:$('#orderStatus').value})});$('#modalBackdrop').classList.add('hidden');toast('تم تحديث الطلب');await loadPage('orders');};return;}
 }catch(err){toast(err.message,true);}
});
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();$('#loginError').textContent='';try{await api('/admin/login',{method:'POST',body:JSON.stringify({username:$('#username').value.trim(),password:$('#password').value})});await enter();}catch(err){$('#loginError').textContent=err.message;}});
$('#logoutBtn')?.addEventListener('click',async()=>{try{await api('/admin/logout',{method:'POST'});}finally{location.reload();}});
function closeSidebar(){ $('#sidebar')?.classList.remove('open'); $('#sidebarBackdrop')?.classList.remove('visible'); }
function openSidebar(){ $('#sidebar')?.classList.add('open'); $('#sidebarBackdrop')?.classList.add('visible'); }
document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',async()=>{await loadPage(b.dataset.page);closeSidebar();}));
$('#sidebarClose')?.addEventListener('click',closeSidebar);
$('#sidebarBackdrop')?.addEventListener('click',closeSidebar);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar();});

$('#sidebarToggle')?.addEventListener('click',()=>$('#sidebar')?.classList.contains('open')?closeSidebar():openSidebar());
$('#modalClose')?.addEventListener('click',()=>$('#modalBackdrop').classList.add('hidden'));
$('#modalBackdrop')?.addEventListener('click',e=>{if(e.target.id==='modalBackdrop')e.currentTarget.classList.add('hidden');});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='settingsForm')return;
 e.preventDefault();const form=e.target;const data={};
 new FormData(form).forEach((v,k)=>{if(k!=='heroFile'&&k!=='logoFile')data[k]=v;});
 ['cod_enabled','instapay_enabled','cash_transfer_enabled'].forEach(k=>data[k]=form.elements[k].checked?'1':'0');
 data.hero_show_mobile='1';data.hero_show_desktop='1';
 const submit=form.querySelector('button');if(submit){submit.disabled=true;submit.textContent='جارٍ الحفظ...';}
 try{
  const hero=form.querySelector('#heroFile')?.files?.[0],logo=form.querySelector('#logoFile')?.files?.[0];
  if(hero){const uploaded=await upload(hero,'hero');data.hero_media_id=uploaded.id;}
  if(logo){const uploaded=await upload(logo,'logo');data.logo_media_id=uploaded.id;}
  await api('/admin/settings',{method:'PUT',body:JSON.stringify(data)});
  toast(hero?'تم رفع صورة الواجهة وحفظها بنجاح':'تم حفظ إعدادات المتجر');
  await loadPage('settings');
 }catch(err){toast(err.message,true);if(submit){submit.disabled=false;submit.textContent='حفظ الإعدادات';}}
});
(async()=>{try{const s=await api('/admin/session');if(s.authenticated)await enter();}catch(e){console.warn(e);}})();
