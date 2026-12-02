const API_PREFIX = '/api/';
const QR = require('qrcode');
const { randomUUID } = require('node:crypto');
const PROFILE_COLUMNS = 'id,name,email,role,points,created_at';
const PRODUCT_COLUMNS = 'id,name,description,price,stock,category,image_url,active,created_at';

class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const STATIC_QRIS_PAYLOAD = process.env.QRIS_STATIC_PAYLOAD
    || '00020101021126610014COM.GO-JEK.WWW01189360091438892303720210G8892303720303UMI51440014ID.CO.QRIS.WWW0215ID10265369565700303UMI5204581653033605802ID5924MUHAMMAD JAILANI, Gaming6013JAKARTA BARAT61051165062070703A0163042F54';

function parseTLV(data) {
    const elements = [];
    let position = 0;
    while (position + 4 <= data.length) {
        const tag = data.slice(position, position + 2);
        const length = Number.parseInt(data.slice(position + 2, position + 4), 10);
        if (!Number.isInteger(length) || position + 4 + length > data.length) break;
        const value = data.slice(position + 4, position + 4 + length);
        const element = { tag, value };
        if (/^(26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50|51|62)$/.test(tag)) {
            element.children = parseTLV(value);
        }
        elements.push(element);
        position += 4 + length;
    }
    return elements;
}

function buildTLV(elements) {
    return elements.map(element => {
        const value = element.children ? buildTLV(element.children) : element.value;
        return element.tag + String(value.length).padStart(2, '0') + value;
    }).join('');
}

function calculateCRC16(input) {
    let crc = 0xffff;
    for (let index = 0; index < input.length; index++) {
        crc ^= input.charCodeAt(index) << 8;
        for (let bit = 0; bit < 8; bit++) {
            crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

function convertStaticToDynamic(staticPayload, amount) {
    if (!/^000201/.test(staticPayload)) throw new ApiError(500, 'Payload QRIS statis tidak valid.');
    const managed = new Set(['54', '55', '56', '57', '63']);
    const result = [];
    let amountInserted = false;
    for (const element of parseTLV(staticPayload.replace(/6304[A-F0-9]{4}$/i, ''))) {
        if (managed.has(element.tag)) continue;
        if (element.tag === '01') {
            result.push({ tag: '01', value: '12' });
            continue;
        }
        if (element.tag === '58' && !amountInserted) {
            result.push({ tag: '54', value: String(amount) });
            amountInserted = true;
        }
        result.push(element);
    }
    if (!amountInserted) throw new ApiError(500, 'Payload QRIS tidak memiliki tag merchant 58.');
    const withoutCRC = buildTLV(result);
    const crcInput = withoutCRC + '6304';
    return crcInput + calculateCRC16(crcInput);
}

function config() {
    const url = process.env.SUPABASE_URL;
    const anonKey = process.env.SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anonKey || !serviceKey) {
        throw new ApiError(500, 'Supabase belum dikonfigurasi di environment Vercel.');
    }
    return { url: url.replace(/\/+$/, ''), anonKey, serviceKey };
}

function parseBody(req) {
    if (req.body && typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') {
        try {
            return JSON.parse(req.body);
        } catch {
            throw new ApiError(400, 'Format JSON tidak valid.');
        }
    }
    return {};
}

async function supabaseRequest(path, { method = 'GET', body, token, admin = false, prefer } = {}) {
    const { url, anonKey, serviceKey } = config();
    const key = admin ? serviceKey : anonKey;
    const headers = {
        apikey: key,
        Accept: 'application/json'
    };
    if (admin) headers.Authorization = `Bearer ${serviceKey}`;
    else if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;

    const response = await fetch(`${url}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let data = null;
    if (text) {
        try {
            data = JSON.parse(text);
        } catch {
            data = { message: text };
        }
    }
    if (!response.ok) {
        const message = data?.msg || data?.message || data?.error_description || data?.error;
        throw new ApiError(response.status, message || 'Permintaan ke Supabase gagal.');
    }
    return data;
}

async function uploadProductImage(dataUrl) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl || '');
    if (!match) throw new ApiError(400, 'Pilih gambar PNG, JPG, atau WebP yang valid.');
    const mimeType = match[1];
    const encoded = match[2];
    if (encoded.length > Math.ceil(2 * 1024 * 1024 * 4 / 3) + 4) {
        throw new ApiError(413, 'Ukuran gambar maksimal 2 MB.');
    }
    const imageBytes = Buffer.from(encoded, 'base64');
    if (!imageBytes.length || imageBytes.length > 2 * 1024 * 1024) {
        throw new ApiError(413, 'Ukuran gambar maksimal 2 MB.');
    }
    const signatures = {
        'image/png': imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
        'image/jpeg': imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff,
        'image/webp': imageBytes.toString('ascii', 0, 4) === 'RIFF' && imageBytes.toString('ascii', 8, 12) === 'WEBP'
    };
    if (!signatures[mimeType]) throw new ApiError(400, 'Format file tidak sesuai dengan isi gambar.');

    const { url, serviceKey } = config();
    const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[mimeType];
    const objectPath = `${randomUUID()}.${extension}`;
    const response = await fetch(`${url}/storage/v1/object/product-images/${objectPath}`, {
        method: 'POST',
        headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Content-Type': mimeType,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'x-upsert': 'false'
        },
        body: imageBytes
    });
    if (!response.ok) {
        const text = await response.text();
        let detail;
        try { detail = JSON.parse(text); } catch { detail = { message: text }; }
        console.error('Product image upload failed:', response.status, detail);
        throw new ApiError(response.status >= 500 ? 502 : response.status, 'Foto gagal diunggah ke Supabase Storage.');
    }
    return `${url}/storage/v1/object/public/product-images/${objectPath}`;
}

function profileView(profile) {
    return {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        role: profile.role,
        points: profile.points
    };
}

function productView(product) {
    return {
        id: product.id,
        name: product.name,
        description: product.description,
        price: product.price,
        stock: product.stock,
        category: product.category,
        imageUrl: product.image_url,
        active: product.active,
        createdAt: product.created_at
    };
}

async function getProfile(id) {
    const rows = await supabaseRequest(
        `/rest/v1/user_profiles?id=eq.${encodeURIComponent(id)}&select=${PROFILE_COLUMNS}`,
        { admin: true }
    );
    if (!rows?.length) throw new ApiError(403, 'Profil akun tidak ditemukan.');
    return rows[0];
}

async function authenticate(req) {
    const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) throw new ApiError(401, 'Silakan login terlebih dahulu.');
    const authUser = await supabaseRequest('/auth/v1/user', { token });
    const profile = await getProfile(authUser.id);
    return { authUser, profile, token };
}

async function requireAdmin(req) {
    const user = await authenticate(req);
    if (user.profile.role !== 'ADMIN') throw new ApiError(403, 'Khusus admin.');
    return user;
}

async function listProducts(activeOnly) {
    const filter = activeOnly ? '&active=eq.true' : '';
    const rows = await supabaseRequest(
        `/rest/v1/products?select=${PRODUCT_COLUMNS}&order=created_at.desc${filter}`,
        { admin: true }
    );
    return rows.map(productView);
}

async function handle(req, res) {
    const requestUrl = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const routePath = requestUrl.searchParams.get('path')
        || requestUrl.pathname.replace(API_PREFIX, '');
    const route = routePath
        .split('/')
        .filter(Boolean)
        .map(decodeURIComponent);
    const method = req.method || 'GET';
    const body = parseBody(req);

    if (method === 'GET' && route[0] === 'products' && route.length === 1) {
        return res.status(200).json(await listProducts(true));
    }
    if (method === 'GET' && route[0] === 'products' && route.length === 2) {
        const rows = await supabaseRequest(
            `/rest/v1/products?id=eq.${encodeURIComponent(route[1])}&active=eq.true&select=${PRODUCT_COLUMNS}&limit=1`,
            { admin: true }
        );
        if (!rows.length) throw new ApiError(404, 'Produk tidak ditemukan.');
        return res.status(200).json(productView(rows[0]));
    }
    if (method === 'POST' && route[0] === 'admin' && route[1] === 'product-images' && route.length === 2) {
        await requireAdmin(req);
        const imageUrl = await uploadProductImage(body.image);
        return res.status(201).json({ imageUrl });
    }
    if (method === 'GET' && route[0] === 'products' && route.length === 3 && route[2] === 'reviews') {
        const [reviews, profiles] = await Promise.all([
            supabaseRequest(
                `/rest/v1/product_reviews?product_id=eq.${encodeURIComponent(route[1])}&select=id,rating,review_text,created_at,customer_id&order=created_at.desc`,
                { admin: true }
            ),
            supabaseRequest('/rest/v1/user_profiles?select=id,name', { admin: true })
        ]);
        const names = new Map(profiles.map(profile => [profile.id, profile.name]));
        return res.status(200).json(reviews.map(review => ({
            id: review.id,
            rating: review.rating,
            text: review.review_text,
            createdAt: review.created_at,
            customerName: names.get(review.customer_id) || 'Pembeli'
        })));
    }

    if (method === 'POST' && route[0] === 'auth' && route[1] === 'register') {
        if (!body.name?.trim() || !body.email?.trim() || !body.password || body.password.length < 8) {
            throw new ApiError(400, 'Nama, email, dan password minimal 8 karakter wajib diisi.');
        }
        const result = await supabaseRequest('/auth/v1/signup', {
            method: 'POST',
            body: { email: body.email.trim().toLowerCase(), password: body.password, data: { name: body.name.trim() } }
        });
        if (!result.access_token || !result.user?.id) {
            return res.status(200).json({
                confirmationRequired: true,
                message: 'Pendaftaran berhasil. Cek email untuk konfirmasi sebelum login.'
            });
        }
        const profile = await getProfile(result.user.id);
        return res.status(200).json({
            ...profileView(profile),
            accessToken: result.access_token,
            refreshToken: result.refresh_token,
            expiresAt: result.expires_at
        });
    }

    if (method === 'POST' && route[0] === 'auth' && route[1] === 'login') {
        const result = await supabaseRequest('/auth/v1/token?grant_type=password', {
            method: 'POST',
            body: { email: body.email?.trim().toLowerCase(), password: body.password }
        });
        if (!result.access_token || !result.user?.id) throw new ApiError(401, 'Email atau password salah.');
        const profile = await getProfile(result.user.id);
        return res.status(200).json({
            ...profileView(profile),
            accessToken: result.access_token,
            refreshToken: result.refresh_token,
            expiresAt: result.expires_at
        });
    }

    if (method === 'POST' && route[0] === 'auth' && route[1] === 'refresh') {
        if (!body.refreshToken) throw new ApiError(401, 'Sesi login berakhir. Silakan login kembali.');
        const result = await supabaseRequest('/auth/v1/token?grant_type=refresh_token', {
            method: 'POST',
            body: { refresh_token: body.refreshToken }
        });
        const profile = await getProfile(result.user.id);
        return res.status(200).json({
            ...profileView(profile),
            accessToken: result.access_token,
            refreshToken: result.refresh_token,
            expiresAt: result.expires_at
        });
    }

    if (method === 'POST' && route[0] === 'auth' && route[1] === 'logout') {
        const { token } = await authenticate(req);
        await supabaseRequest('/auth/v1/logout', { method: 'POST', token });
        return res.status(200).json({ message: 'Logout berhasil.' });
    }

    if (method === 'GET' && route[0] === 'auth' && route[1] === 'me') {
        const { profile } = await authenticate(req);
        return res.status(200).json(profileView(profile));
    }

    if (method === 'POST' && route[0] === 'checkout' && route.length === 1) {
        const { profile } = await authenticate(req);
        const shippingRates = { JNE: 15000, JNT: 12000, SICEPAT: 10000 };
        const shippingMethod = String(body.shippingMethod || 'JNE').toUpperCase();
        const shippingCost = shippingRates[shippingMethod];
        if (!shippingCost) throw new ApiError(400, 'Metode pengiriman tidak valid.');
        if (Number(body.shippingCost) !== shippingCost) throw new ApiError(400, 'Biaya ongkir tidak sesuai metode pengiriman.');
        const result = await supabaseRequest('/rest/v1/rpc/place_order', {
            method: 'POST',
            admin: true,
            body: {
                p_customer_id: profile.id,
                p_items: body.items,
                p_points_to_use: body.pointsToUse ?? 0,
                p_shipping_address: body.shippingAddress,
                p_shipping_method: body.shippingMethod,
                p_shipping_cost: body.shippingCost
            }
        });
        const dynamicPayload = convertStaticToDynamic(STATIC_QRIS_PAYLOAD, Number(result.total));
        const dynamicImage = await QR.toDataURL(dynamicPayload, {
            errorCorrectionLevel: 'M',
            margin: 2,
            width: 700
        });
        await supabaseRequest(
            `/rest/v1/orders?id=eq.${encodeURIComponent(result.orderId)}`,
            {
                method: 'PATCH',
                admin: true,
                body: {
                    qris_payload: dynamicPayload,
                    qris_image_url: dynamicImage
                }
            }
        );
        return res.status(200).json({
            ...result,
            qrisImageUrl: dynamicImage,
            qrisPayload: dynamicPayload
        });
    }

    if (method === 'GET' && route[0] === 'orders' && route.length === 1) {
        const { profile } = await authenticate(req);
        const rows = await supabaseRequest(
            `/rest/v1/orders?customer_id=eq.${encodeURIComponent(profile.id)}&select=id,subtotal,discount,total,points_earned,points_used,status,shipping_address,shipping_method,shipping_cost,tracking_number,shipped_at,created_at,qris_image_url,order_items(id,product_id,item_name,quantity,unit_price)&order=created_at.desc`,
            { admin: true }
        );
        return res.status(200).json(rows.map(orderView));
    }

    if (method === 'POST' && route[0] === 'orders' && route.length === 3 && route[2] === 'reviews') {
        const { profile } = await authenticate(req);
        const orderId = route[1];
        const orders = await supabaseRequest(
            `/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&customer_id=eq.${encodeURIComponent(profile.id)}&select=id,status`,
            { admin: true }
        );
        if (!orders.length) throw new ApiError(404, 'Pesanan tidak ditemukan.');
        if (orders[0].status !== 'COMPLETED') throw new ApiError(400, 'Review hanya tersedia setelah pesanan selesai.');

        const productId = Number(body.productId);
        const rating = Number(body.rating);
        if (!Number.isSafeInteger(productId) || productId <= 0 ||
            !Number.isInteger(rating) || rating < 1 || rating > 5 ||
            !body.text?.trim() || body.text.trim().length > 1000) {
            throw new ApiError(400, 'Produk, rating, dan ulasan tidak valid.');
        }
        const items = await supabaseRequest(
            `/rest/v1/order_items?order_id=eq.${encodeURIComponent(orderId)}&product_id=eq.${encodeURIComponent(productId)}&select=id&limit=1`,
            { admin: true }
        );
        if (!items.length) throw new ApiError(400, 'Produk tidak termasuk dalam pesanan ini.');

        const existing = await supabaseRequest(
            `/rest/v1/product_reviews?order_id=eq.${encodeURIComponent(orderId)}&product_id=eq.${encodeURIComponent(productId)}&customer_id=eq.${encodeURIComponent(profile.id)}&select=id&limit=1`,
            { admin: true }
        );
        if (existing.length) throw new ApiError(400, 'Produk ini sudah direview untuk pesanan tersebut.');

        const rows = await supabaseRequest('/rest/v1/product_reviews', {
            method: 'POST',
            admin: true,
            body: {
                order_id: Number(orderId),
                product_id: productId,
                customer_id: profile.id,
                rating,
                review_text: body.text.trim()
            },
            prefer: 'return=representation'
        });
        return res.status(200).json({
            id: rows[0].id,
            rating: rows[0].rating,
            text: rows[0].review_text,
            createdAt: rows[0].created_at
        });
    }

    if (route[0] === 'orders' && route.length === 3 && route[2] === 'messages') {
        const { authUser, profile } = await authenticate(req);
        const orderId = route[1];
        const orders = await supabaseRequest(
            `/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=id,customer_id`,
            { admin: true }
        );
        if (!orders.length) throw new ApiError(404, 'Pesanan tidak ditemukan.');
        if (profile.role !== 'ADMIN' && orders[0].customer_id !== authUser.id) {
            throw new ApiError(403, 'Anda tidak memiliki akses ke percakapan pesanan ini.');
        }

        if (method === 'GET') {
            const [messages, users] = await Promise.all([
                supabaseRequest(
                    `/rest/v1/chat_messages?order_id=eq.${encodeURIComponent(orderId)}&select=id,sender_id,message,created_at&order=created_at.asc`,
                    { admin: true }
                ),
                supabaseRequest('/rest/v1/user_profiles?select=id,name,role', { admin: true })
            ]);
            const names = new Map(users.map(user => [user.id, { name: user.name, role: user.role }]));
            return res.status(200).json(messages.map(message => {
                const sender = names.get(message.sender_id);
                return {
                    id: message.id,
                    senderId: message.sender_id,
                    senderName: sender?.name || 'Pengguna',
                    senderRole: sender?.role || 'CUSTOMER',
                    message: message.message,
                    createdAt: message.created_at
                };
            }));
        }
        if (method === 'POST') {
            if (!body.message?.trim() || body.message.trim().length > 2000) {
                throw new ApiError(400, 'Pesan tidak boleh kosong dan maksimal 2000 karakter.');
            }
            const rows = await supabaseRequest('/rest/v1/chat_messages', {
                method: 'POST',
                admin: true,
                body: {
                    order_id: Number(orderId),
                    sender_id: authUser.id,
                    message: body.message.trim()
                },
                prefer: 'return=representation'
            });
            return res.status(200).json({
                id: rows[0].id,
                senderId: rows[0].sender_id,
                senderName: profile.name,
                senderRole: profile.role,
                message: rows[0].message,
                createdAt: rows[0].created_at
            });
        }
    }

    if (method === 'GET' && route[0] === 'points' && route[1] === 'history') {
        const { profile } = await authenticate(req);
        const rows = await supabaseRequest(
            `/rest/v1/point_transactions?user_id=eq.${encodeURIComponent(profile.id)}&select=id,amount,description,created_at&order=created_at.desc`,
            { admin: true }
        );
        return res.status(200).json(rows.map(row => ({
            id: row.id,
            amount: row.amount,
            description: row.description,
            createdAt: row.created_at
        })));
    }

    if (method === 'PUT' && route[0] === 'profile' && route.length === 1) {
        const { profile, token } = await authenticate(req);
        if (!body.name?.trim() || !body.email?.trim()) throw new ApiError(400, 'Nama dan email wajib diisi.');
        if (body.password && body.password.length < 8) throw new ApiError(400, 'Password minimal 8 karakter.');
        await supabaseRequest('/auth/v1/user', {
            method: 'PUT',
            token,
            body: {
                email: body.email.trim().toLowerCase(),
                data: { name: body.name.trim() },
                ...(body.password ? { password: body.password } : {})
            }
        });
        const rows = await supabaseRequest(
            `/rest/v1/user_profiles?id=eq.${encodeURIComponent(profile.id)}`,
            { method: 'PATCH', admin: true, body: { name: body.name.trim() }, prefer: 'return=representation' }
        );
        return res.status(200).json(profileView(rows[0]));
    }

    if (method === 'GET' && route[0] === 'admin' && route[1] === 'stats') {
        await requireAdmin(req);
        const [orders, users, products] = await Promise.all([
            supabaseRequest('/rest/v1/orders?select=total,status', { admin: true }),
            supabaseRequest('/rest/v1/user_profiles?select=id', { admin: true }),
            supabaseRequest('/rest/v1/products?select=id', { admin: true })
        ]);
        const revenueStatuses = new Set(['PAID', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'PAID_DEMO']);
        const pendingStatuses = new Set(['PENDING_PAYMENT', 'PAID', 'PROCESSING']);
        return res.status(200).json({
            revenue: orders.filter(order => revenueStatuses.has(order.status)).reduce((sum, order) => sum + order.total, 0),
            orders: orders.length,
            customers: users.length,
            products: products.length,
            pending: orders.filter(order => pendingStatuses.has(order.status)).length
        });
    }

    if (method === 'GET' && route[0] === 'admin' && route[1] === 'customers') {
        await requireAdmin(req);
        const rows = await supabaseRequest(
            `/rest/v1/user_profiles?role=eq.CUSTOMER&select=${PROFILE_COLUMNS}&order=created_at.desc`,
            { admin: true }
        );
        return res.status(200).json(rows.map(profileView));
    }

    if (method === 'GET' && route[0] === 'admin' && route[1] === 'orders') {
        await requireAdmin(req);
        const [orders, users] = await Promise.all([
            supabaseRequest('/rest/v1/orders?select=id,customer_id,subtotal,discount,total,points_earned,status,shipping_address,shipping_method,shipping_cost,tracking_number,shipped_at,created_at&order=created_at.desc', { admin: true }),
            supabaseRequest('/rest/v1/user_profiles?select=id,name,email', { admin: true })
        ]);
        const profiles = new Map(users.map(user => [user.id, user]));
        return res.status(200).json(orders.map(order => ({
            id: order.id,
            customerName: profiles.get(order.customer_id)?.name || '',
            customerEmail: profiles.get(order.customer_id)?.email || '',
            subtotal: order.subtotal,
            discount: order.discount,
            total: order.total,
            pointsEarned: order.points_earned,
            status: order.status,
            shippingMethod: order.shipping_method,
            shippingCost: order.shipping_cost,
            trackingNumber: order.tracking_number,
            shippedAt: order.shipped_at,
            createdAt: order.created_at
        })));
    }

    if (method === 'PATCH' && route[0] === 'admin' && route[1] === 'orders' && route[3] === 'status') {
        await requireAdmin(req);
        if (body.status === 'SHIPPED' && (!body.trackingNumber?.trim() || body.trackingNumber.trim().length < 5)) {
            throw new ApiError(400, 'Nomor resi wajib diisi saat pesanan dikirim.');
        }
        const result = await supabaseRequest('/rest/v1/rpc/set_order_status', {
            method: 'POST',
            admin: true,
            body: {
                p_order_id: route[2],
                p_next_status: body.status,
                p_tracking_number: body.status === 'SHIPPED' ? body.trackingNumber.trim() : null
            }
        });
        return res.status(200).json(result);
    }

    if (route[0] === 'admin' && route[1] === 'products') {
        await requireAdmin(req);
        if (method === 'POST' && route.length === 2) {
            if (!body.name?.trim() || !Number.isSafeInteger(Number(body.price)) || Number(body.price) <= 0 ||
                !Number.isInteger(Number(body.stock)) || Number(body.stock) < 0) {
                throw new ApiError(400, 'Nama, harga, dan stok produk tidak valid.');
            }
            const rows = await supabaseRequest('/rest/v1/products', {
                method: 'POST',
                admin: true,
                body: {
                    name: body.name.trim(),
                    description: body.description || '',
                    price: Number(body.price),
                    stock: Number(body.stock),
                    category: body.category || '',
                    image_url: body.imageUrl || '',
                    active: body.active !== false
                },
                prefer: 'return=representation'
            });
            return res.status(200).json(productView(rows[0]));
        }
        if (route.length === 3 && method === 'PUT') {
            const rows = await supabaseRequest(`/rest/v1/products?id=eq.${encodeURIComponent(route[2])}`, {
                method: 'PATCH',
                admin: true,
                body: {
                    name: body.name,
                    description: body.description || '',
                    price: body.price,
                    stock: body.stock,
                    category: body.category || '',
                    image_url: body.imageUrl || ''
                },
                prefer: 'return=representation'
            });
            if (!rows.length) throw new ApiError(404, 'Produk tidak ditemukan.');
            return res.status(200).json(productView(rows[0]));
        }
        if (route.length === 3 && method === 'DELETE') {
            const rows = await supabaseRequest(`/rest/v1/products?id=eq.${encodeURIComponent(route[2])}`, {
                method: 'PATCH',
                admin: true,
                body: { active: false },
                prefer: 'return=representation'
            });
            if (!rows.length) throw new ApiError(404, 'Produk tidak ditemukan.');
            return res.status(200).json({ message: 'Produk dinonaktifkan.' });
        }
    }

    throw new ApiError(404, 'Endpoint tidak ditemukan.');
}

function orderView(order) {
    return {
        id: order.id,
        subtotal: order.subtotal,
        discount: order.discount,
        total: order.total,
        pointsEarned: order.points_earned,
        pointsUsed: order.points_used,
        status: order.status,
        shippingAddress: order.shipping_address,
        shippingMethod: order.shipping_method,
        shippingCost: order.shipping_cost,
        trackingNumber: order.tracking_number,
        shippedAt: order.shipped_at,
        createdAt: order.created_at,
        qrisImageUrl: order.qris_image_url,
        items: (order.order_items || []).map(item => ({
            id: item.id,
            productId: item.product_id,
            name: item.item_name,
            quantity: item.quantity,
            unitPrice: item.unit_price
        }))
    };
}

module.exports = async function handler(req, res) {
    try {
        if (req.method === 'OPTIONS') return res.status(204).end();
        await handle(req, res);
    } catch (error) {
        const status = error instanceof ApiError ? error.status : 500;
        if (status >= 500) console.error('API request failed:', error);
        res.status(status).json({
            error: status === 500 ? 'Terjadi kesalahan server. Periksa konfigurasi Supabase di Vercel.' : error.message
        });
    }
};
