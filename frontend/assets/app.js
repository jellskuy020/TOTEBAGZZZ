const $=id=>document.getElementById(id), money=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let user=null,products=[],cart=[],designImage=null,designX=350,designY=290;
let activeCategory='ALL',orderStatusFilter='ALL';
let myOrderRows=[];
const AUTH_SESSION_KEY='totebagz.supabase.session';
function authSession(){try{return JSON.parse(localStorage.getItem(AUTH_SESSION_KEY)||'null')}catch{return null}}
function saveAuthSession(data){if(data.accessToken)localStorage.setItem(AUTH_SESSION_KEY,JSON.stringify({access_token:data.accessToken,refresh_token:data.refreshToken,expires_at:data.expiresAt}));}
async function api(url,opts={},allowRefresh=true){
    const session=authSession();
    const endpoint=`/api/handler?path=${encodeURIComponent(url.replace(/^\/+/,''))}`;
    const send=(currentSession)=>fetch(endpoint,{credentials:'same-origin',...opts,headers:{'Content-Type':'application/json',...(opts.headers||{}),...(currentSession?.access_token?{Authorization:`Bearer ${currentSession.access_token}`}:{})}});
    let response=await send(session);
    if(response.status===401&&allowRefresh&&session?.refresh_token&&!url.startsWith('/auth/')){
        const refreshed=await fetch('/api/handler?path=auth%2Frefresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refreshToken:session.refresh_token})});
        if(refreshed.ok){const refreshedUser=await refreshed.json();saveAuthSession(refreshedUser);user=refreshedUser;syncUser();response=await send(authSession())}
        else localStorage.removeItem(AUTH_SESSION_KEY);
    }
    let data=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(data.error||'Permintaan gagal');
    saveAuthSession(data);
    return data;
}
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2400)}
function view(id){document.querySelectorAll('.view').forEach(x=>x.classList.remove('active'));$(id).classList.add('active');if(id==='cart')renderCart();if(id==='studio')drawDesign();if(id==='points')loadPoints();window.scrollTo({top:0,behavior:'smooth'})}
document.querySelectorAll('[data-view]').forEach(x=>x.onclick=e=>{e.preventDefault();view(x.dataset.view)});
$('accountBtn').onclick=()=>view('account');
function setAuthMode(mode){let loginMode=mode==='login';$('loginForm').hidden=!loginMode;$('registerForm').hidden=loginMode;$('loginTab').classList.toggle('active',loginMode);$('registerTab').classList.toggle('active',!loginMode);$('loginTab').setAttribute('aria-selected',String(loginMode));$('registerTab').setAttribute('aria-selected',String(!loginMode))}
$('loginTab').onclick=()=>setAuthMode('login');$('registerTab').onclick=()=>setAuthMode('register');$('goRegister').onclick=()=>setAuthMode('register');$('goLogin').onclick=()=>setAuthMode('login');
async function loadProducts(){
    try{
        products=await api('/products');
    }catch(e){
        products=[
            {id:1,name:'Everyday Canvas Tote',description:'Totebag kanvas untuk aktivitas harian.',price:69000,stock:40,category:'Canvas',imageUrl:'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=600&q=80'},
            {id:2,name:'Sunday Market Bag',description:'Tote ringan untuk jalan santai dan belanja.',price:79000,stock:30,category:'Daily',imageUrl:'https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=600&q=80'},
            {id:3,name:'Minimalist Daily Tote',description:'Desain minimalis dengan ruang penyimpanan luas.',price:85000,stock:25,category:'Minimalist',imageUrl:'https://images.unsplash.com/photo-1591561954557-26941169b49e?auto=format&fit=crop&w=600&q=80'},
            {id:4,name:'The Workday Tote',description:'Tote premium untuk kebutuhan kerja dan kuliah.',price:99000,stock:20,category:'Premium',imageUrl:'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=600&q=80'}
        ];
        toast('Menampilkan katalog demo. Hubungkan Supabase untuk data live.');
    }
    renderProducts();
}
function card(p){return `<article class="product"><button type="button" class="product-image-button" onclick="openProduct(${p.id})" aria-label="Lihat ${escapeHtml(p.name)}"><img src="${escapeHtml(p.imageUrl||'')}" alt="${escapeHtml(p.name)}"></button><div><small>${escapeHtml(p.category||'TOTEBAGZ')}</small><h3><button type="button" class="product-title" onclick="openProduct(${p.id})">${escapeHtml(p.name)}</button></h3><span class="price">${money(p.price)}</span><small class="stock-label">${p.stock>0?`Stok ${p.stock}`:'Stok habis'}</small><button class="btn dark" onclick="addProduct(${p.id})" ${p.stock<1?'disabled':''}>${p.stock>0?'Tambah ke keranjang':'Stok habis'}</button></div></article>`}
function renderProducts(list=null){
    const source=list||products;
    $('homeProducts').innerHTML=source.slice(0,4).map(card).join('');
    let filtered=source.filter(p=>activeCategory==='ALL'||p.category===activeCategory);
    const query=$('search').value.trim().toLowerCase();
    if(query)filtered=filtered.filter(p=>(p.name+' '+(p.description||'')).toLowerCase().includes(query));
    const sort=$('sortProducts').value;
    if(sort==='price-low')filtered=[...filtered].sort((a,b)=>a.price-b.price);
    if(sort==='price-high')filtered=[...filtered].sort((a,b)=>b.price-a.price);
    if(sort==='newest')filtered=[...filtered].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
    $('shopProducts').innerHTML=filtered.map(card).join('')||'<div class="empty-products">Produk tidak ditemukan.</div>';
    renderCategoryFilters();
}
$('search').oninput=()=>renderProducts();
$('sortProducts').onchange=()=>renderProducts();
function renderCategoryFilters(){
    const categories=['ALL',...new Set(products.map(p=>p.category).filter(Boolean))];
    $('categoryFilters').innerHTML=categories.map(category=>`<button type="button" class="${activeCategory===category?'active':''}" data-category="${escapeHtml(category)}">${category==='ALL'?'Semua':escapeHtml(category)}</button>`).join('');
    document.querySelectorAll('[data-category]').forEach(button=>button.onclick=()=>{activeCategory=button.dataset.category;renderProducts()});
}
function openProduct(id){
    const p=products.find(x=>x.id===id);if(!p)return;
    const related=products.filter(x=>x.id!==p.id&&(x.category||'')==(p.category||'')).slice(0,4);
    const fallbackRelated=related.length?related:products.filter(x=>x.id!==p.id).slice(0,4);
    $('productDetail').innerHTML=`<div class="product-detail-grid"><div class="product-detail-gallery"><div class="detail-main-image"><img src="${escapeHtml(p.imageUrl||'')}" alt="${escapeHtml(p.name)}"></div></div><div class="product-detail-info"><small class="detail-category">${escapeHtml(p.category||'TOTEBAGZ')}</small><h1>${escapeHtml(p.name)}</h1><div class="detail-rating" id="detailRating">Memuat rating...</div><strong class="detail-price">${money(p.price)}</strong><p class="detail-description">${escapeHtml(p.description||'Tote bag premium TOTEBAGZ untuk aktivitas sehari-hari.')}</p><div class="detail-stock"><span>Stok</span><b>${p.stock>0?p.stock:'Habis'}</b></div><div class="detail-quantity"><span>Jumlah</span><div class="qty-control"><button type="button" onclick="changeDetailQuantity(${p.id},-1)">−</button><span id="detailQuantity">1</span><button type="button" onclick="changeDetailQuantity(${p.id},1)">+</button></div></div><div class="detail-actions"><button class="btn light" onclick="addProductQuantity(${p.id},'cart')" ${p.stock<1?'disabled':''}>Masukkan Keranjang</button><button class="btn dark" onclick="addProductQuantity(${p.id},'buy')" ${p.stock<1?'disabled':''}>Beli Sekarang</button></div></div></div><div class="detail-section"><div id="detailReviews"><h2>Ulasan Pembeli</h2><p>Memuat ulasan...</p></div></div><div class="detail-section"><h2>Produk Lainnya</h2><div class="products detail-related">${fallbackRelated.map(card).join('')}</div></div>`;
    view('product');
    loadProductReviews(p.id,true);
}
async function loadProductReviews(productId,detail=false){
    try{
        const reviews=await api('/products/'+productId+'/reviews');
        const average=reviews.length?reviews.reduce((sum,r)=>sum+r.rating,0)/reviews.length:0;
        if(detail){
            if($('detailRating'))$('detailRating').innerHTML=reviews.length?`<span>★ ${average.toFixed(1)}</span> · ${reviews.length} ulasan`:'Belum ada ulasan';
            if($('detailReviews'))$('detailReviews').innerHTML=`<h2>Ulasan Pembeli</h2>`+(reviews.length?reviews.map(r=>`<article class="product-review"><div><b>${escapeHtml(r.customerName)}</b><span>${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span></div><p>${escapeHtml(r.text)}</p><small>${new Date(r.createdAt).toLocaleDateString('id-ID')}</small></article>`).join(''):'<p>Belum ada ulasan untuk produk ini.</p>');
        }else if($('productReviews')){
            $('productReviews').innerHTML=`<h3>Ulasan pembeli ${reviews.length?`<span>${average.toFixed(1)} ★ · ${reviews.length} ulasan</span>`:''}</h3>`+(reviews.length?reviews.map(r=>`<article class="product-review"><div><b>${escapeHtml(r.customerName)}</b><span>${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span></div><p>${escapeHtml(r.text)}</p><small>${new Date(r.createdAt).toLocaleDateString('id-ID')}</small></article>`).join(''):'<p>Belum ada ulasan untuk produk ini.</p>');
        }
    }catch(e){
        if(detail&&$('detailReviews'))$('detailReviews').innerHTML=`<h2>Ulasan Pembeli</h2><p>${escapeHtml(e.message)}</p>`;
    }
}
function closeProductModal(){ $('productModal').hidden=true;document.body.classList.remove('modal-open') }
document.querySelectorAll('[data-close-modal]').forEach(el=>el.onclick=closeProductModal);
function addProduct(id){let p=products.find(x=>x.id===id);if(!p||p.stock<1)return toast('Stok produk habis');let line=cart.find(x=>x.productId===id);if(line){if(line.quantity>=p.stock)return toast('Jumlah sudah mencapai stok tersedia');line.quantity+=1}else cart.push({productId:p.id,name:p.name,price:p.price,quantity:1});updateCart();toast('Produk masuk keranjang')}
function changeDetailQuantity(id,delta){
    const p=products.find(x=>x.id===id);if(!p)return;
    const current=Number($('detailQuantity')?.textContent||1);
    $('detailQuantity').textContent=String(Math.min(p.stock,Math.max(1,current+delta)));
}
function addProductQuantity(id,action){
    const p=products.find(x=>x.id===id);if(!p||p.stock<1)return toast('Stok produk habis');
    const quantity=Number($('detailQuantity')?.textContent||1);
    let line=cart.find(x=>x.productId===id);
    if(line){line.quantity=Math.min(p.stock,line.quantity+quantity)}else cart.push({productId:p.id,name:p.name,price:p.price,quantity});
    updateCart();
    if(action==='buy'){closeProductModal();view('cart')}else toast('Produk masuk keranjang');
}
function updateCart(){$('cartCount').textContent=cart.length}
function renderCart(){ $('cartItems').innerHTML=cart.length?cart.map((p,i)=>{const stock=p.productId?(products.find(x=>x.id===p.productId)?.stock||20):20;return `<div class="cartline"><div><b>${escapeHtml(p.name)}</b><small>${money(p.price)} / item</small></div><div class="cart-actions"><div class="qty-control"><button type="button" onclick="changeCartQty(${i},-1)" ${p.quantity<=1?'disabled':''}>−</button><span>${p.quantity}</span><button type="button" onclick="changeCartQty(${i},1)" ${p.quantity>=stock?'disabled':''}>+</button></div><b>${money(p.price*p.quantity)}</b><button class="btn light" onclick="removeCart(${i})">Hapus</button></div></div>`}).join(''):'<p>Keranjang masih kosong.</p>';let sub=cart.reduce((a,b)=>a+b.price*b.quantity,0),pts=Math.min(Number($('usePoints').value||0),user?.points||0,Math.floor(sub/10));const shipping=Number(($('shippingMethod')?.value||'JNE|15000').split('|')[1]);$('subtotal').textContent=money(sub);$('discount').textContent='-'+money(pts*10);$('shippingCost').textContent=money(shipping);$('total').textContent=money(sub-pts*10+shipping);$('usePoints').max=user?.points||0}
function removeCart(i){cart.splice(i,1);updateCart();renderCart()}
function changeCartQty(i,delta){const line=cart[i];if(!line)return;const stock=line.productId?(products.find(p=>p.id===line.productId)?.stock||20):20;line.quantity=Math.min(stock,Math.max(1,line.quantity+delta));renderCart()}
$('usePoints').oninput=renderCart;
$('shippingMethod').onchange=renderCart;
$('checkout').onclick=async()=>{if(!user){toast('Login dulu sebelum checkout');view('account');return}if(!cart.length)return toast('Keranjang kosong');let address=$('address').value.trim();if(!address)return toast('Isi alamat pengiriman');const [shippingMethod,shippingCost]=($('shippingMethod').value||'JNE|15000').split('|');try{let res=await api('/checkout',{method:'POST',body:JSON.stringify({items:cart.map(x=>({productId:x.productId,quantity:x.quantity,customName:x.name.startsWith('Custom')?x.name:null,designData:x.designData||null})),pointsToUse:Number($('usePoints').value||0),shippingAddress:address,shippingMethod,shippingCost:Number(shippingCost)})});cart=[];updateCart();$('usePoints').value=0;user.points=res.pointsBalance;syncUser();$('paymentDetails').innerHTML=`<h2>Pesanan #${escapeHtml(res.orderId)} menunggu pembayaran</h2><p>Metode pengiriman: <strong>${escapeHtml(res.shippingMethod)}</strong> · Ongkir ${money(res.shippingCost)}</p><p>Scan QRIS dinamis berikut untuk membayar tepat <strong>${money(res.total)}</strong>.</p><img class="qris-image" src="${escapeHtml(res.qrisImageUrl)}" alt="QRIS dinamis pembayaran"><p>Pembayaran akan diverifikasi admin secara manual sebelum pesanan diproses.</p><button class="btn dark" data-view="orders" onclick="view('orders')">Lihat pesanan</button>`;view('payment')}catch(e){toast(e.message)}};
$('login').onclick=async()=>{try{user=await api('/auth/login',{method:'POST',body:JSON.stringify({email:$('loginEmail').value,password:$('loginPassword').value})});syncUser();toast('Login berhasil');view('home')}catch(e){toast(e.message)}};
$('register').onclick=async()=>{try{const result=await api('/auth/register',{method:'POST',body:JSON.stringify({name:$('regName').value,email:$('regEmail').value,password:$('regPassword').value})});if(result.confirmationRequired){toast(result.message);return}user=result;syncUser();toast('Akun berhasil dibuat');view('home')}catch(e){toast(e.message)}};
$('logout').onclick=async()=>{try{await api('/auth/logout',{method:'POST'})}catch(e){}localStorage.removeItem(AUTH_SESSION_KEY);user=null;syncUser();setAuthMode('login');toast('Logout berhasil')};
function syncUser(){ $('accountBtn').textContent=user?user.name.split(' ')[0]:'Login';$('accountStatus').textContent=user?`Login sebagai ${user.name} (${user.role}) · ${user.email}`:'Masuk untuk melihat pesanan dan mengelola akunmu.';$('pointsBadge').textContent=(user?.points||0)+' PTS';$('bigPoints').textContent=(user?.points||0)+' PTS';$('authPanel').hidden=Boolean(user);$('profilePanel').hidden=!user;$('logout').hidden=!user;if(user?.role==='ADMIN'){$('accountBtn').onclick=()=>view('admin')}else $('accountBtn').onclick=()=>view('account')}
async function loadPoints(){if(!user){$('pointHistory').textContent='Login untuk melihat riwayat poin.';return}try{let tx=await api('/points/history');$('pointHistory').innerHTML=tx.map(t=>`<p>${t.description}: <b>${t.amount>0?'+':''}${t.amount} poin</b></p>`).join('')||'Belum ada transaksi.'}catch(e){$('pointHistory').textContent=e.message}}
$('loadAdmin').onclick=async()=>{try{let data=await api('/admin/orders');$('adminData').innerHTML='<h3>Pesanan</h3>'+data.map(o=>`<p>#${o.id} · ${o.customerName} (${o.customerEmail}) · ${money(o.total)} · ${o.status}</p>`).join('')||'Belum ada pesanan.'}catch(e){toast(e.message)}};
let productPreviewUrl=null;
$('pImageFile').onchange=()=>{
    const file=$('pImageFile').files[0];
    if(productPreviewUrl)URL.revokeObjectURL(productPreviewUrl);
    productPreviewUrl=null;
    $('productUploadPreview').hidden=!file;
    if(!file)return;
    productPreviewUrl=URL.createObjectURL(file);
    $('productUploadPreviewImage').src=productPreviewUrl;
    $('productUploadFileName').textContent=file.name;
};
function readFileAsDataUrl(file){
    return new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('Gambar tidak dapat dibaca.'));
        reader.readAsDataURL(file);
    });
}
$('createProduct').onclick=async()=>{
    const button=$('createProduct');
    const file=$('pImageFile').files[0];
    const name=$('pName').value.trim();
    const description=$('pDesc').value.trim();
    const price=Number($('pPrice').value);
    const stock=Number($('pStock').value);
    if(!name||!description||!Number.isSafeInteger(price)||price<1||!Number.isInteger(stock)||stock<0)return toast('Lengkapi nama, deskripsi, harga, dan stok produk.');
    if(!file)return toast('Pilih foto produk terlebih dahulu.');
    if(file.size>2*1024*1024)return toast('Ukuran gambar maksimal 2 MB.');
    button.disabled=true;
    try{
        const image=await readFileAsDataUrl(file);
        const upload=await api('/admin/product-images',{method:'POST',body:JSON.stringify({image})});
        await api('/admin/products',{method:'POST',body:JSON.stringify({name,price,stock,category:$('pCategory').value.trim(),imageUrl:upload.imageUrl,description,active:true})});
        toast('Produk dan foto berhasil ditambahkan');
        $('pName').value='';$('pPrice').value='';$('pStock').value='';$('pCategory').value='';$('pDesc').value='';$('pImageFile').value='';
        $('productUploadPreview').hidden=true;
        if(productPreviewUrl)URL.revokeObjectURL(productPreviewUrl);
        productPreviewUrl=null;
        await loadProducts();
        await loadAdminProducts();
    }catch(e){toast(e.message)}
    finally{button.disabled=false}
};
const cv=$('designCanvas'),cx=cv.getContext('2d');
function drawDesign(){
    cx.clearRect(0,0,700,560);
    const color=$('bagColor').value;
    cx.save();
    cx.fillStyle='rgba(53,42,30,.14)';
    cx.beginPath();cx.ellipse(350,518,190,17,0,0,Math.PI*2);cx.fill();
    cx.restore();
    cx.beginPath();cx.lineWidth=25;cx.strokeStyle=color;cx.moveTo(260,210);cx.bezierCurveTo(248,34,452,34,440,210);cx.stroke();
    cx.beginPath();cx.lineWidth=3;cx.strokeStyle='rgba(92,75,56,.48)';cx.moveTo(260,210);cx.bezierCurveTo(248,34,452,34,440,210);cx.stroke();
    const bagPath=()=>{
        cx.beginPath();cx.moveTo(190,190);cx.quadraticCurveTo(190,180,205,180);cx.lineTo(495,180);cx.quadraticCurveTo(510,180,510,195);cx.lineTo(535,495);cx.quadraticCurveTo(537,520,514,520);cx.lineTo(186,520);cx.quadraticCurveTo(163,520,165,495);cx.closePath();
    };
    const fabric=cx.createLinearGradient(170,200,530,500);
    fabric.addColorStop(0,'rgba(255,255,255,.2)');fabric.addColorStop(.48,color);fabric.addColorStop(1,'rgba(50,38,27,.12)');
    bagPath();cx.fillStyle=color;cx.fill();
    bagPath();cx.save();cx.clip();cx.fillStyle=fabric;cx.fillRect(160,175,380,350);
    cx.strokeStyle='rgba(255,255,255,.12)';cx.lineWidth=1;
    for(let x=180;x<530;x+=12){cx.beginPath();cx.moveTo(x,205);cx.lineTo(x,510);cx.stroke()}
    cx.restore();
    bagPath();cx.strokeStyle='rgba(92,75,56,.55)';cx.lineWidth=3;cx.stroke();
    cx.beginPath();cx.moveTo(198,199);cx.lineTo(502,199);cx.strokeStyle='rgba(92,75,56,.35)';cx.lineWidth=2;cx.stroke();
    cx.save();cx.fillStyle=$('textColor').value;cx.textAlign='center';cx.textBaseline='middle';cx.font=`bold 30px ${$('fontChoice').value}`;cx.shadowColor='rgba(255,255,255,.32)';cx.shadowBlur=3;cx.fillText($('designText').value||'YOUR DESIGN',350,330,270);cx.restore();
    if(designImage){let scale=Math.min(130/designImage.width,110/designImage.height);cx.drawImage(designImage,designX-designImage.width*scale/2,designY-designImage.height*scale/2,designImage.width*scale,designImage.height*scale)}
    window.update3dPreview?.(cv,color);
}
['bagColor','designText','fontChoice','textColor'].forEach(id=>$(id).addEventListener('input',drawDesign));
$('uploadImage').onchange=e=>{let f=e.target.files[0];if(!f)return;let img=new Image();img.onload=()=>{designImage=img;drawDesign()};img.src=URL.createObjectURL(f)};
cv.onpointerdown=e=>{if(!designImage)return;cv.setPointerCapture(e.pointerId);cv.dataset.drag='1'};cv.onpointermove=e=>{if(cv.dataset.drag!=='1')return;let r=cv.getBoundingClientRect();designX=(e.clientX-r.left)*700/r.width;designY=(e.clientY-r.top)*560/r.height;drawDesign()};cv.onpointerup=()=>cv.dataset.drag='0';
$('resetDesign').onclick=()=>{$('bagColor').value='#d9c4a4';$('designText').value='';$('fontChoice').value='Georgia';$('textColor').value='#49382b';$('uploadImage').value='';designImage=null;designX=350;designY=290;drawDesign()};
$('downloadDesign').onclick=()=>{let a=document.createElement('a');a.download='totebagz-design.png';a.href=cv.toDataURL();a.click()};
$('customAdd').onclick=()=>{cart.push({name:'Custom Design Tote',price:89000,quantity:1,designData:cv.toDataURL()});updateCart();toast('Custom tote masuk keranjang');view('cart')};
async function init(){drawDesign();await loadProducts();try{user=await api('/auth/me');syncUser()}catch(e){syncUser()}}
init();
if(window.matchMedia('(pointer: fine)').matches&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    let cursorX=0,cursorY=0,proximityFrame=0;
    const proximityRadius=130;
    const resetProximity=button=>{
        button.style.removeProperty('--cursor-x');
        button.style.removeProperty('--cursor-y');
        button.style.removeProperty('--cursor-scale');
        button.classList.remove('cursor-near');
    };
    const resetAllProximity=()=>document.querySelectorAll('button.cursor-near').forEach(resetProximity);
    document.addEventListener('pointermove',event=>{
        if(event.pointerType!=='mouse')return;
        cursorX=event.clientX;cursorY=event.clientY;
        if(proximityFrame)return;
        proximityFrame=requestAnimationFrame(()=>{
            proximityFrame=0;
            document.querySelectorAll('button:not(:disabled)').forEach(button=>{
                const rect=button.getBoundingClientRect();
                if(!rect.width||!rect.height){resetProximity(button);return}
                const dx=cursorX-(rect.left+rect.width/2);
                const dy=cursorY-(rect.top+rect.height/2);
                const distance=Math.hypot(dx,dy);
                if(distance>=proximityRadius){resetProximity(button);return}
                const strength=1-distance/proximityRadius;
                const direction=distance||1;
                button.style.setProperty('--cursor-x',`${dx/direction*5*strength}px`);
                button.style.setProperty('--cursor-y',`${dy/direction*5*strength}px`);
                button.style.setProperty('--cursor-scale',(1+0.035*strength).toFixed(3));
                button.classList.add('cursor-near');
            });
        });
    });
    document.addEventListener('pointerleave',resetAllProximity);
    window.addEventListener('blur',resetAllProximity);
}
// TOTEBAGZ premium account and operations extensions
const originalSyncUser=syncUser;
syncUser=function(){originalSyncUser();if(user){$('profileName').value=user.name;$('profileEmail').value=user.email;$('profilePassword').value='';}};
const oldView=view;
view=function(id){oldView(id);if(id==='orders')loadMyOrders();if(id==='admin')loadAdminOverview();};
$('saveProfile').onclick=async()=>{try{user=await api('/profile',{method:'PUT',body:JSON.stringify({name:$('profileName').value,email:$('profileEmail').value,password:$('profilePassword').value||null})});syncUser();toast('Profil berhasil diperbarui')}catch(e){toast(e.message)}};
async function loadMyOrders(){
    if(!user){$('myOrders').textContent='Login untuk melihat pesanan.';return}
    try{
        myOrderRows=await api('/orders');
        renderMyOrders();
    }catch(e){$('myOrders').textContent=e.message}
}
function renderMyOrders(){
    const groupedStatuses={PAID:['PAID','PROCESSING']};
    const filtered=myOrderRows.filter(o=>orderStatusFilter==='ALL'||(groupedStatuses[orderStatusFilter]||[orderStatusFilter]).includes(o.status));
    const statusLabels={PENDING_PAYMENT:'Menunggu pembayaran',PAID:'Pembayaran terverifikasi',PROCESSING:'Sedang diproses',SHIPPED:'Sedang dikirim',COMPLETED:'Selesai',CANCELLED:'Dibatalkan'};
    $('myOrders').innerHTML=filtered.length?filtered.map(o=>{
        const reviewItems=o.status==='COMPLETED'?(o.items||[]).filter(item=>item.productId).map(item=>`<div class="review-form"><div><b>${escapeHtml(item.name)}</b><small>${item.quantity} item</small></div><select id="rating-${o.id}-${item.productId}" aria-label="Rating ${escapeHtml(item.name)}"><option value="5">5 ★</option><option value="4">4 ★</option><option value="3">3 ★</option><option value="2">2 ★</option><option value="1">1 ★</option></select><textarea id="review-${o.id}-${item.productId}" maxlength="1000" placeholder="Tulis pengalamanmu..."></textarea><button class="btn light" onclick="submitReview(${o.id},${item.productId})">Kirim review</button></div>`).join(''):'';
        const shipping=o.shippingMethod?`<div class="shipping-box"><small>PENGIRIMAN</small><b>${escapeHtml(o.shippingMethod)}</b><span>Ongkir ${money(o.shippingCost||0)}</span></div>`:'';
        const tracking=o.trackingNumber?`<div class="tracking-box"><small>NOMOR RESI</small><b>${escapeHtml(o.trackingNumber)}</b>${o.shippedAt?`<span>Dikirim ${new Date(o.shippedAt).toLocaleString('id-ID')}</span>`:''}</div>`:'';
        return `<article class="order-card"><div><b>Pesanan #${o.id}</b><small>${new Date(o.createdAt).toLocaleString('id-ID')}</small></div><span class="status">${escapeHtml(statusLabels[o.status]||o.status)}</span><p>Total <b>${money(o.total)}</b> · Poin digunakan ${o.pointsUsed} · Poin didapat ${o.pointsEarned}</p><small>${escapeHtml(o.shippingAddress||'')}</small>${shipping}${tracking}${o.status==='PENDING_PAYMENT'&&o.qrisImageUrl?`<div class="pending-payment"><p>Bayar tepat ${money(o.total)} dengan QRIS dinamis berikut.</p><img class="qris-image" src="${escapeHtml(o.qrisImageUrl)}" alt="QRIS dinamis pembayaran"></div>`:''}<div class="order-actions"><button class="btn light" onclick="openChat(${o.id})">Chat admin</button></div>${reviewItems?`<div class="review-list"><h3>Beri ulasan</h3>${reviewItems}</div>`:''}</article>`;
    }).join(''):'Tidak ada pesanan pada status ini.';
}
document.querySelectorAll('[data-order-status]').forEach(button=>button.onclick=()=>{orderStatusFilter=button.dataset.orderStatus;document.querySelectorAll('[data-order-status]').forEach(b=>b.classList.toggle('active',b===button));renderMyOrders()});
let activeChatOrderId=null,chatTimer=null;
async function openChat(orderId){
    if(!user)return view('account');
    activeChatOrderId=orderId;
    $('chatModalTitle').textContent='Pesanan #'+orderId;
    $('chatModal').hidden=false;
    document.body.classList.add('modal-open');
    await loadChat();
    if(chatTimer)clearInterval(chatTimer);
    chatTimer=setInterval(loadChat,5000);
}
function closeChat(){activeChatOrderId=null;if(chatTimer)clearInterval(chatTimer);chatTimer=null;$('chatModal').hidden=true;document.body.classList.remove('modal-open')}
document.querySelectorAll('[data-close-chat]').forEach(el=>el.onclick=closeChat);
async function loadChat(){
    if(!activeChatOrderId)return;
    try{
        const messages=await api('/orders/'+activeChatOrderId+'/messages');
        $('chatMessages').innerHTML=messages.length?messages.map(m=>{
            const mine=user.role==='ADMIN'?m.senderRole==='ADMIN':m.senderRole==='CUSTOMER';
            return `<article class="chat-message ${mine?'mine':'other'}"><small>${escapeHtml(m.senderRole==='ADMIN'?'Admin':'Pembeli')} · ${new Date(m.createdAt).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</small><p>${escapeHtml(m.message)}</p></article>`;
        }).join(''):'<p class="chat-empty">Belum ada pesan. Mulai percakapan dengan admin.</p>';
        $('chatMessages').scrollTop=$('chatMessages').scrollHeight;
    }catch(e){$('chatMessages').innerHTML=`<p class="chat-empty">${escapeHtml(e.message)}</p>`}
}
$('chatForm').onsubmit=async event=>{
    event.preventDefault();
    if(!activeChatOrderId)return;
    const message=$('chatInput').value.trim();
    if(!message)return;
    try{
        await api('/orders/'+activeChatOrderId+'/messages',{method:'POST',body:JSON.stringify({message})});
        $('chatInput').value='';
        await loadChat();
    }catch(e){toast(e.message)}
};
async function submitReview(orderId,productId){
    const rating=Number($('rating-'+orderId+'-'+productId).value);
    const text=$('review-'+orderId+'-'+productId).value.trim();
    if(text.length<3)return toast('Ulasan minimal 3 karakter');
    try{
        await api('/orders/'+orderId+'/reviews',{method:'POST',body:JSON.stringify({productId,rating,text})});
        toast('Review berhasil dikirim');
        await loadMyOrders();
    }catch(e){toast(e.message)}
}
async function loadAdminOverview(){try{let s=await api('/admin/stats');$('adminStats').innerHTML=[['Omzet',money(s.revenue)],['Pesanan',s.orders],['Customer',s.customers],['Produk',s.products],['Perlu diproses',s.pending]].map(x=>`<div class="stat-card"><small>${x[0]}</small><strong>${x[1]}</strong></div>`).join('');loadAdminProducts();}catch(e){$('adminStats').textContent=e.message}}
$('loadCustomers').onclick=async()=>{try{let rows=await api('/admin/customers');$('customerData').innerHTML='<h3>Customer terdaftar</h3>'+rows.map(c=>`<div class="customer-row"><b>${c.name}</b><span>${c.email}</span><span>${c.points} poin</span></div>`).join('')||'Belum ada customer.'}catch(e){toast(e.message)}};
const oldLoadAdmin=$('loadAdmin').onclick;
const orderStatusTargets={PENDING_PAYMENT:['PAID','CANCELLED'],PAID:['PROCESSING','SHIPPED','COMPLETED'],PROCESSING:['SHIPPED','COMPLETED'],SHIPPED:['COMPLETED'],PAID_DEMO:['PROCESSING','SHIPPED','COMPLETED','CANCELLED']};
const orderStatusLabels={PENDING_PAYMENT:'Menunggu pembayaran QRIS',PAID:'Pembayaran terverifikasi',PROCESSING:'Diproses',SHIPPED:'Dikirim',COMPLETED:'Selesai',CANCELLED:'Dibatalkan',PAID_DEMO:'Lunas (demo)'};
$('loadAdmin').onclick=async()=>{try{let data=await api('/admin/orders');$('adminData').innerHTML='<h3>Pesanan · verifikasi pembayaran dan update status</h3>'+data.map(o=>{let targets=orderStatusTargets[o.status]||[];let options=[o.status,...targets].map(s=>`<option value="${s}" ${s===targets[0]?'selected':''}>${orderStatusLabels[s]||s}</option>`).join('');const trackingField=o.status==='SHIPPED'||o.status==='COMPLETED'?`<div class="tracking-admin"><small>Nomor resi</small><b>${escapeHtml(o.trackingNumber||'-')}</b></div>`:`<input id="tracking-${o.id}" class="tracking-input" maxlength="80" placeholder="Nomor resi" value="${escapeHtml(o.trackingNumber||'')}">`;const shippingField=`<div class="tracking-admin"><small>Pengiriman</small><b>${escapeHtml(o.shippingMethod||'JNE')} · ${money(o.shippingCost||0)}</b></div>`;return `<div class="admin-order"><div><b>#${o.id} · ${escapeHtml(o.customerName)}</b><small>${escapeHtml(o.customerEmail)}</small><span>${money(o.total)}</span></div><select id="status-${o.id}">${options}</select>${shippingField}${trackingField}<button class="btn light" ${targets.length?'':'disabled'} onclick="updateOrderStatus(${o.id})">${o.status==='PENDING_PAYMENT'?'Konfirmasi':'Update'}</button><button class="btn light" onclick="openChat(${o.id})">Chat customer</button></div>`}).join('')||'Belum ada pesanan.';loadAdminOverview()}catch(e){toast(e.message)}};
async function updateOrderStatus(id){const status=$('status-'+id).value;const trackingInput=$('tracking-'+id);const trackingNumber=trackingInput?.value.trim()||'';if(status==='SHIPPED'&&!trackingNumber)return toast('Isi nomor resi sebelum mengirim pesanan');try{await api('/admin/orders/'+id+'/status',{method:'PATCH',body:JSON.stringify({status,trackingNumber})});toast(status==='SHIPPED'?'Pesanan dikirim dan nomor resi tersimpan':'Status pesanan diperbarui');$('loadAdmin').click()}catch(e){toast(e.message)}}
// Product catalog management: edit and soft-delete from the admin catalog panel.
const adminProductPanel=document.createElement('div');adminProductPanel.className='panel';adminProductPanel.style.marginTop='16px';adminProductPanel.innerHTML='<h3>Kelola katalog</h3><div id="adminProducts"></div>';$('admin').insertBefore(adminProductPanel,$('admin').lastElementChild);
async function loadAdminProducts(){try{let rows=await api('/products');$('adminProducts').innerHTML=rows.map(p=>`<div class="admin-product"><div><b>${p.name}</b><small>${money(p.price)} · stok ${p.stock}</small></div><button class="btn light" onclick="editProduct(${p.id})">Edit</button><button class="btn light" onclick="removeProduct(${p.id})">Nonaktifkan</button></div>`).join('')}catch(e){$('adminProducts').textContent=e.message}}
window.editProduct=async id=>{let p=products.find(x=>x.id===id)|| (await api('/products/'+id));let name=prompt('Nama produk',p.name);if(name===null)return;let price=Number(prompt('Harga (Rp)',p.price));let stock=Number(prompt('Stok',p.stock));try{await api('/admin/products/'+id,{method:'PUT',body:JSON.stringify({...p,name,price,stock})});toast('Produk diperbarui');await loadProducts();await loadAdminProducts()}catch(e){toast(e.message)}};
window.removeProduct=async id=>{if(!confirm('Nonaktifkan produk ini?'))return;try{await api('/admin/products/'+id,{method:'DELETE'});toast('Produk dinonaktifkan');await loadProducts();await loadAdminProducts()}catch(e){toast(e.message)}};
const oldInit=init;
init=async()=>{await oldInit();if(user?.role==='ADMIN'){loadAdminOverview();loadAdminProducts()}};
// Re-run initialization after the premium extensions have been registered.
init();
