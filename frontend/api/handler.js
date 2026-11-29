const API_PREFIX = '/api/';
const PROFILE_COLUMNS = 'id,name,email,role,points,created_at';
const PRODUCT_COLUMNS = 'id,name,description,price,stock,category,image_url,active,created_at';

class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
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
        const result = await supabaseRequest('/rest/v1/rpc/place_order', {
            method: 'POST',
            admin: true,
            body: {
                p_customer_id: profile.id,
                p_items: body.items,
                p_points_to_use: body.pointsToUse ?? 0,
                p_shipping_address: body.shippingAddress
            }
        });
        return res.status(200).json(result);
    }

    if (method === 'GET' && route[0] === 'orders' && route.length === 1) {
        const { profile } = await authenticate(req);
        const rows = await supabaseRequest(
            `/rest/v1/orders?customer_id=eq.${encodeURIComponent(profile.id)}&select=id,subtotal,discount,total,points_earned,points_used,status,shipping_address,created_at,qris_image_url&order=created_at.desc`,
            { admin: true }
        );
        return res.status(200).json(rows.map(orderView));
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
            supabaseRequest('/rest/v1/orders?select=id,customer_id,subtotal,discount,total,points_earned,status,created_at&order=created_at.desc', { admin: true }),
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
            createdAt: order.created_at
        })));
    }

    if (method === 'PATCH' && route[0] === 'admin' && route[1] === 'orders' && route[3] === 'status') {
        await requireAdmin(req);
        const result = await supabaseRequest('/rest/v1/rpc/set_order_status', {
            method: 'POST',
            admin: true,
            body: { p_order_id: route[2], p_next_status: body.status }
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
        createdAt: order.created_at,
        qrisImageUrl: order.qris_image_url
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
