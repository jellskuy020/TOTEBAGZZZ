const $=id=>document.getElementById(id), money=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let user=null,products=[],cart=[],designImage=null,designX=350,designY=290;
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
async function loadProducts(){try{products=await api('/products')}catch(e){toast('Produk belum bisa dimuat. Cek konfigurasi Supabase di Vercel.');return}renderProducts()}
function card(p){return `<article class="product"><img src="${p.imageUrl||''}" alt="${p.name}"><div><small>${p.category||'TOTEBAGZ'}</small><h3>${p.name}</h3><span class="price">${money(p.price)}</span><button class="btn dark" onclick="addProduct(${p.id})">Tambah ke keranjang</button></div></article>`}
function renderProducts(list=products){$('homeProducts').innerHTML=list.slice(0,4).map(card).join('');$('shopProducts').innerHTML=list.map(card).join('')}
$('search').oninput=e=>renderProducts(products.filter(p=>p.name.toLowerCase().includes(e.target.value.toLowerCase())));
function addProduct(id){let p=products.find(x=>x.id===id);cart.push({productId:p.id,name:p.name,price:p.price,quantity:1});updateCart();toast('Produk masuk keranjang')}
function updateCart(){$('cartCount').textContent=cart.length}
function renderCart(){ $('cartItems').innerHTML=cart.length?cart.map((p,i)=>`<div class="cartline"><b>${p.name}</b><span>${money(p.price)} <button class="btn light" onclick="removeCart(${i})">Hapus</button></span></div>`).join(''):'<p>Keranjang masih kosong.</p>';let sub=cart.reduce((a,b)=>a+b.price*b.quantity,0),pts=Math.min(Number($('usePoints').value||0),user?.points||0,Math.floor(sub/10));$('subtotal').textContent=money(sub);$('discount').textContent='-'+money(pts*10);$('total').textContent=money(sub-pts*10);$('usePoints').max=user?.points||0}
function removeCart(i){cart.splice(i,1);updateCart();renderCart()}
$('usePoints').oninput=renderCart;
$('checkout').onclick=async()=>{if(!user){toast('Login dulu sebelum checkout');view('account');return}if(!cart.length)return toast('Keranjang kosong');let address=$('address').value.trim();if(!address)return toast('Isi alamat pengiriman');try{let res=await api('/checkout',{method:'POST',body:JSON.stringify({items:cart.map(x=>({productId:x.productId,quantity:x.quantity,customName:x.name.startsWith('Custom')?x.name:null,designData:x.designData||null})),pointsToUse:Number($('usePoints').value||0),shippingAddress:address})});cart=[];updateCart();$('usePoints').value=0;user.points=res.pointsBalance;syncUser();$('paymentDetails').innerHTML=`<h2>Pesanan #${escapeHtml(res.orderId)} menunggu pembayaran</h2><p>Transfer tepat sejumlah <strong>${money(res.total)}</strong> menggunakan QRIS di bawah ini.</p><img class="qris-image" src="${escapeHtml(res.qrisImageUrl)}" alt="QRIS pembayaran"><p>Pembayaran akan diverifikasi admin secara manual sebelum pesanan diproses.</p><button class="btn dark" data-view="orders" onclick="view('orders')">Lihat pesanan</button>`;view('payment')}catch(e){toast(e.message)}};
$('login').onclick=async()=>{try{user=await api('/auth/login',{method:'POST',body:JSON.stringify({email:$('loginEmail').value,password:$('loginPassword').value})});syncUser();toast('Login berhasil');view('home')}catch(e){toast(e.message)}};
$('register').onclick=async()=>{try{const result=await api('/auth/register',{method:'POST',body:JSON.stringify({name:$('regName').value,email:$('regEmail').value,password:$('regPassword').value})});if(result.confirmationRequired){toast(result.message);return}user=result;syncUser();toast('Akun berhasil dibuat');view('home')}catch(e){toast(e.message)}};
$('logout').onclick=async()=>{try{await api('/auth/logout',{method:'POST'})}catch(e){}localStorage.removeItem(AUTH_SESSION_KEY);user=null;syncUser();setAuthMode('login');toast('Logout berhasil')};
function syncUser(){ $('accountBtn').textContent=user?user.name.split(' ')[0]:'Login';$('accountStatus').textContent=user?`Login sebagai ${user.name} (${user.role}) · ${user.email}`:'Masuk untuk melihat pesanan dan mengelola akunmu.';$('pointsBadge').textContent=(user?.points||0)+' PTS';$('bigPoints').textContent=(user?.points||0)+' PTS';$('authPanel').hidden=Boolean(user);$('profilePanel').hidden=!user;$('logout').hidden=!user;if(user?.role==='ADMIN'){$('accountBtn').onclick=()=>view('admin')}else $('accountBtn').onclick=()=>view('account')}
async function loadPoints(){if(!user){$('pointHistory').textContent='Login untuk melihat riwayat poin.';return}try{let tx=await api('/points/history');$('pointHistory').innerHTML=tx.map(t=>`<p>${t.description}: <b>${t.amount>0?'+':''}${t.amount} poin</b></p>`).join('')||'Belum ada transaksi.'}catch(e){$('pointHistory').textContent=e.message}}
$('loadAdmin').onclick=async()=>{try{let data=await api('/admin/orders');$('adminData').innerHTML='<h3>Pesanan</h3>'+data.map(o=>`<p>#${o.id} · ${o.customerName} (${o.customerEmail}) · ${money(o.total)} · ${o.status}</p>`).join('')||'Belum ada pesanan.'}catch(e){toast(e.message)}};
$('createProduct').onclick=async()=>{try{await api('/admin/products',{method:'POST',body:JSON.stringify({name:$('pName').value,price:Number($('pPrice').value),stock:Number($('pStock').value),category:$('pCategory').value,imageUrl:$('pImage').value,description:$('pDesc').value,active:true})});toast('Produk berhasil ditambahkan');await loadProducts()}catch(e){toast(e.message)}};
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
async function loadMyOrders(){if(!user){$('myOrders').textContent='Login untuk melihat pesanan.';return}try{let rows=await api('/orders');$('myOrders').innerHTML=rows.length?rows.map(o=>`<article class="order-card"><div><b>Pesanan #${o.id}</b><small>${new Date(o.createdAt).toLocaleString('id-ID')}</small></div><span class="status">${escapeHtml(o.status)}</span><p>Total <b>${money(o.total)}</b> · Poin digunakan ${o.pointsUsed} · Poin didapat ${o.pointsEarned}</p><small>${escapeHtml(o.shippingAddress||'')}</small>${o.status==='PENDING_PAYMENT'&&o.qrisImageUrl?`<div class="pending-payment"><p>Bayar tepat ${money(o.total)} dengan QRIS, lalu tunggu verifikasi admin.</p><img class="qris-image" src="${escapeHtml(o.qrisImageUrl)}" alt="QRIS pembayaran"></div>`:''}</article>`).join(''):'Belum ada pesanan. Yuk pilih totebag favoritmu.'}catch(e){$('myOrders').textContent=e.message}}
async function loadAdminOverview(){try{let s=await api('/admin/stats');$('adminStats').innerHTML=[['Omzet',money(s.revenue)],['Pesanan',s.orders],['Customer',s.customers],['Produk',s.products],['Perlu diproses',s.pending]].map(x=>`<div class="stat-card"><small>${x[0]}</small><strong>${x[1]}</strong></div>`).join('');loadAdminProducts();}catch(e){$('adminStats').textContent=e.message}}
$('loadCustomers').onclick=async()=>{try{let rows=await api('/admin/customers');$('customerData').innerHTML='<h3>Customer terdaftar</h3>'+rows.map(c=>`<div class="customer-row"><b>${c.name}</b><span>${c.email}</span><span>${c.points} poin</span></div>`).join('')||'Belum ada customer.'}catch(e){toast(e.message)}};
const oldLoadAdmin=$('loadAdmin').onclick;
const orderStatusTargets={PENDING_PAYMENT:['PAID','CANCELLED'],PAID:['PROCESSING','SHIPPED','COMPLETED'],PROCESSING:['SHIPPED','COMPLETED'],SHIPPED:['COMPLETED'],PAID_DEMO:['PROCESSING','SHIPPED','COMPLETED','CANCELLED']};
const orderStatusLabels={PENDING_PAYMENT:'Menunggu pembayaran QRIS',PAID:'Pembayaran terverifikasi',PROCESSING:'Diproses',SHIPPED:'Dikirim',COMPLETED:'Selesai',CANCELLED:'Dibatalkan',PAID_DEMO:'Lunas (demo)'};
$('loadAdmin').onclick=async()=>{try{let data=await api('/admin/orders');$('adminData').innerHTML='<h3>Pesanan · verifikasi pembayaran dan update status</h3>'+data.map(o=>{let targets=orderStatusTargets[o.status]||[];let options=[o.status,...targets].map(s=>`<option value="${s}" ${s===targets[0]?'selected':''}>${orderStatusLabels[s]||s}</option>`).join('');return `<div class="admin-order"><div><b>#${o.id} · ${escapeHtml(o.customerName)}</b><small>${escapeHtml(o.customerEmail)}</small><span>${money(o.total)}</span></div><select id="status-${o.id}">${options}</select><button class="btn light" ${targets.length?'':'disabled'} onclick="updateOrderStatus(${o.id})">${o.status==='PENDING_PAYMENT'?'Konfirmasi':'Update'}</button></div>`}).join('')||'Belum ada pesanan.';loadAdminOverview()}catch(e){toast(e.message)}};
async function updateOrderStatus(id){try{await api('/admin/orders/'+id+'/status',{method:'PATCH',body:JSON.stringify({status:$('status-'+id).value})});toast('Status pesanan diperbarui');$('loadAdmin').click()}catch(e){toast(e.message)}}
// Product catalog management: edit and soft-delete from the admin catalog panel.
const adminProductPanel=document.createElement('div');adminProductPanel.className='panel';adminProductPanel.style.marginTop='16px';adminProductPanel.innerHTML='<h3>Kelola katalog</h3><div id="adminProducts"></div>';$('admin').insertBefore(adminProductPanel,$('admin').lastElementChild);
async function loadAdminProducts(){try{let rows=await api('/products');$('adminProducts').innerHTML=rows.map(p=>`<div class="admin-product"><div><b>${p.name}</b><small>${money(p.price)} · stok ${p.stock}</small></div><button class="btn light" onclick="editProduct(${p.id})">Edit</button><button class="btn light" onclick="removeProduct(${p.id})">Nonaktifkan</button></div>`).join('')}catch(e){$('adminProducts').textContent=e.message}}
window.editProduct=async id=>{let p=products.find(x=>x.id===id)|| (await api('/products/'+id));let name=prompt('Nama produk',p.name);if(name===null)return;let price=Number(prompt('Harga (Rp)',p.price));let stock=Number(prompt('Stok',p.stock));try{await api('/admin/products/'+id,{method:'PUT',body:JSON.stringify({...p,name,price,stock})});toast('Produk diperbarui');await loadProducts();await loadAdminProducts()}catch(e){toast(e.message)}};
window.removeProduct=async id=>{if(!confirm('Nonaktifkan produk ini?'))return;try{await api('/admin/products/'+id,{method:'DELETE'});toast('Produk dinonaktifkan');await loadProducts();await loadAdminProducts()}catch(e){toast(e.message)}};
const oldInit=init;
init=async()=>{await oldInit();if(user?.role==='ADMIN'){loadAdminOverview();loadAdminProducts()}};
// Re-run initialization after the premium extensions have been registered.
init();
