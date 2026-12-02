package com.totebagz.controller;

import com.totebagz.model.*;
import com.totebagz.repo.*;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ResourceLoader;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api")
public class ApiController {
    private static final long CUSTOM_TOTE_PRICE = 89_000L;
    private final UserRepository users; private final ProductRepository products; private final OrderRepository orders;
    private final OrderItemRepository items; private final PointTransactionRepository pointTx;
    private final ProductReviewRepository reviews; private final ChatMessageRepository chatMessages;
    private final PasswordEncoder encoder;
    private final ResourceLoader resourceLoader;
    @Value("${payment.qris.image-url:}") private String qrisImageUrl;

    public ApiController(UserRepository u,ProductRepository p,OrderRepository o,OrderItemRepository i,
                         PointTransactionRepository pt,ProductReviewRepository rv,ChatMessageRepository cm,
                         PasswordEncoder e,ResourceLoader r){
        users=u;products=p;orders=o;items=i;pointTx=pt;reviews=rv;chatMessages=cm;encoder=e;resourceLoader=r;
    }
    record RegisterRequest(@NotBlank String name,@Email @NotBlank String email,@Size(min=8) String password){}
    record LoginRequest(@Email @NotBlank String email,@NotBlank String password){}
    record UserView(Long id,String name,String email,String role,Integer points){}
    record ItemRequest(Long productId,Integer quantity,String customName,String designData){}
    record CheckoutRequest(List<ItemRequest> items,Integer pointsToUse,@NotBlank String shippingAddress,String shippingMethod,Long shippingCost){}
    private User current(HttpSession session){Object id=session.getAttribute("userId");return id==null?null:users.findById((Long)id).orElse(null);}
    private UserView view(User u){return new UserView(u.getId(),u.getName(),u.getEmail(),u.getRole(),u.getPoints());}
    private ResponseEntity<?> unauthorized(){return ResponseEntity.status(401).body(Map.of("error","Silakan login terlebih dahulu."));}

    @PostMapping("/auth/register")
    public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest r,HttpSession session){
        if(users.findByEmail(r.email().toLowerCase()).isPresent())return ResponseEntity.badRequest().body(Map.of("error","Email sudah digunakan."));
        User u=users.save(new User(r.name(),r.email().toLowerCase(),encoder.encode(r.password()),"CUSTOMER"));
        session.setAttribute("userId",u.getId());return ResponseEntity.ok(view(u));
    }
    @PostMapping("/auth/login")
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest r,HttpSession session){
        User u=users.findByEmail(r.email().toLowerCase()).orElse(null);
        if(u==null||!encoder.matches(r.password(),u.getPassword()))return ResponseEntity.status(401).body(Map.of("error","Email atau password salah."));
        session.setAttribute("userId",u.getId());return ResponseEntity.ok(view(u));
    }
    @PostMapping("/auth/logout") public ResponseEntity<?> logout(HttpSession s){s.invalidate();return ResponseEntity.ok(Map.of("message","Logout berhasil."));}
    @GetMapping("/auth/me") public ResponseEntity<?> me(HttpSession s){User u=current(s);return u==null?unauthorized():ResponseEntity.ok(view(u));}

    @GetMapping("/products") public List<Product> allProducts(){return products.findByActiveTrue();}
    @GetMapping("/products/{id}") public ResponseEntity<?> product(@PathVariable Long id){return products.findById(id).<ResponseEntity<?>>map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());}

    @PostMapping("/checkout") @Transactional
    public ResponseEntity<?> checkout(@Valid @RequestBody CheckoutRequest r,HttpSession session){
        User u=current(session);if(u==null)return unauthorized();
        if(r.items()==null||r.items().isEmpty())return ResponseEntity.badRequest().body(Map.of("error","Keranjang kosong."));
        if(!isQrisConfigured())return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","Gambar QRIS belum tersedia. Letakkan qris.jpg di static/assets atau atur QRIS_IMAGE_URL."));
        String shippingMethod=Objects.toString(r.shippingMethod(),"JNE").toUpperCase();
        long shippingCost=switch(shippingMethod){case "JNE"->15_000L;case "JNT"->12_000L;case "SICEPAT"->10_000L;default->-1L;};
        if(shippingCost<0||r.shippingCost()==null||r.shippingCost()!=shippingCost)return ResponseEntity.badRequest().body(Map.of("error","Metode atau biaya pengiriman tidak valid."));
        long subtotal=0;List<Map.Entry<Product,ItemRequest>> productLines=new ArrayList<>();Map<Long,Integer> requestedByProduct=new HashMap<>();
        for(ItemRequest line:r.items()){
            if(line==null)return ResponseEntity.badRequest().body(Map.of("error","Item pesanan tidak valid."));
            int qty=line.quantity()==null?1:line.quantity();if(qty<1||qty>20)return ResponseEntity.badRequest().body(Map.of("error","Jumlah produk tidak valid."));
            if(line.productId()!=null){
                Product p=products.findById(line.productId()).orElse(null);
                if(p==null||!p.isActive())return ResponseEntity.badRequest().body(Map.of("error","Produk tidak tersedia atau stok kurang."));
                int requestedQty=requestedByProduct.merge(p.getId(),qty,Integer::sum);
                if(p.getStock()<requestedQty)return ResponseEntity.badRequest().body(Map.of("error","Produk tidak tersedia atau stok kurang."));
                subtotal+=p.getPrice()*qty;productLines.add(Map.entry(p,line));
            }else{
                subtotal+=CUSTOM_TOTE_PRICE*qty;productLines.add(new AbstractMap.SimpleEntry<>(null,line));
            }
        }
        int requested=r.pointsToUse()==null?0:Math.max(0,r.pointsToUse());
        int use=(int)Math.min(Math.min(requested,u.getPoints()),subtotal/10); // 100 pts = Rp10.000
        long discount=(long)use*10;long total=subtotal-discount+shippingCost;int earned=(int)((subtotal-discount)/10_000*10); // Rp10.000 earns 10 pts
        ShopOrder order=orders.save(new ShopOrder(u,subtotal,discount,total,earned,use,r.shippingAddress(),shippingMethod,shippingCost));
        for(var line:productLines){Product p=line.getKey();ItemRequest req=line.getValue();int q=req.quantity()==null?1:req.quantity();
            if(p!=null){p.setStock(p.getStock()-q);products.save(p);items.save(new OrderItem(order,p,p.getName(),q,p.getPrice(),null));}
            else items.save(new OrderItem(order,null,req.customName()==null?"Custom Tote":req.customName(),q,CUSTOM_TOTE_PRICE,req.designData()));
        }
        u.setPoints(u.getPoints()-use);users.save(u);
        if(use>0)pointTx.save(new PointTransaction(u,-use,"Poin ditahan untuk pesanan #"+order.getId()));
        return ResponseEntity.ok(Map.of("orderId",order.getId(),"subtotal",subtotal,"discount",discount,"total",total,"shippingMethod",shippingMethod,"shippingCost",shippingCost,"pointsEarned",earned,"pointsBalance",u.getPoints(),"status",order.getStatus(),"qrisImageUrl",qrisImageUrl));
    }
    @GetMapping("/orders") public ResponseEntity<?> myOrders(HttpSession s){
        User u=current(s);if(u==null)return unauthorized();
        List<Map<String,Object>> result=new ArrayList<>();
        for(ShopOrder o:orders.findByCustomerIdOrderByCreatedAtDesc(u.getId())){
            Map<String,Object> view=new LinkedHashMap<>();
            view.put("id",o.getId());view.put("subtotal",o.getSubtotal());view.put("discount",o.getDiscount());
            view.put("total",o.getTotal());view.put("pointsEarned",o.getPointsEarned());view.put("pointsUsed",o.getPointsUsed());
            view.put("status",o.getStatus());view.put("shippingAddress",o.getShippingAddress());
            view.put("shippingMethod",o.getShippingMethod());view.put("shippingCost",o.getShippingCost());
            view.put("trackingNumber",o.getTrackingNumber());view.put("shippedAt",o.getShippedAt());
            view.put("createdAt",o.getCreatedAt());view.put("qrisImageUrl",qrisImageUrl==null?"":qrisImageUrl);
            List<Map<String,Object>> orderItems=new ArrayList<>();
            for(OrderItem item:items.findByOrder_Id(o.getId())){
                Map<String,Object> itemView=new LinkedHashMap<>();
                itemView.put("id",item.getId());itemView.put("productId",item.getProduct()==null?null:item.getProduct().getId());
                itemView.put("name",item.getItemName());itemView.put("quantity",item.getQuantity());itemView.put("unitPrice",item.getUnitPrice());
                orderItems.add(itemView);
            }
            view.put("items",orderItems);result.add(view);
        }
        return ResponseEntity.ok(result);
    }
    @GetMapping("/products/{id}/reviews")
    public ResponseEntity<?> productReviews(@PathVariable Long id){
        return ResponseEntity.ok(reviews.findByProduct_IdOrderByCreatedAtDesc(id).stream().map(r->Map.of(
            "id",r.getId(),"rating",r.getRating(),"text",r.getReviewText(),
            "customerName",r.getCustomer().getName(),"createdAt",r.getCreatedAt())).toList());
    }
    record ReviewRequest(@NotNull Long productId,@Min(1) @Max(5) Integer rating,@Size(min=3,max=1000) String text){}
    @PostMapping("/orders/{orderId}/reviews")
    public ResponseEntity<?> submitReview(@PathVariable Long orderId,@Valid @RequestBody ReviewRequest r,HttpSession s){
        User customer=current(s);if(customer==null)return unauthorized();
        ShopOrder order=orders.findById(orderId).orElse(null);
        if(order==null||!order.getCustomer().getId().equals(customer.getId()))return ResponseEntity.status(404).body(Map.of("error","Pesanan tidak ditemukan."));
        if(!"COMPLETED".equals(order.getStatus()))return ResponseEntity.badRequest().body(Map.of("error","Review hanya tersedia setelah pesanan selesai."));
        Product product=products.findById(r.productId()).orElse(null);
        if(product==null)return ResponseEntity.badRequest().body(Map.of("error","Produk tidak ditemukan."));
        boolean purchased=items.findByOrder_Id(orderId).stream().anyMatch(item->item.getProduct()!=null&&item.getProduct().getId().equals(r.productId()));
        if(!purchased)return ResponseEntity.badRequest().body(Map.of("error","Produk tidak termasuk dalam pesanan ini."));
        if(reviews.findByOrder_IdAndProduct_IdAndCustomer_Id(orderId,r.productId(),customer.getId()).isPresent())return ResponseEntity.badRequest().body(Map.of("error","Produk ini sudah direview untuk pesanan tersebut."));
        ProductReview review=reviews.save(new ProductReview(order,product,customer,r.rating(),r.text().trim()));
        return ResponseEntity.ok(Map.of("id",review.getId(),"rating",review.getRating(),"text",review.getReviewText(),"createdAt",review.getCreatedAt()));
    }
    record ChatRequest(@NotBlank @Size(max=2000) String message){}
    @GetMapping("/orders/{orderId}/messages")
    public ResponseEntity<?> getMessages(@PathVariable Long orderId,HttpSession s){
        User user=current(s);if(user==null)return unauthorized();
        ShopOrder order=orders.findById(orderId).orElse(null);
        if(order==null)return ResponseEntity.status(404).body(Map.of("error","Pesanan tidak ditemukan."));
        if(!"ADMIN".equals(user.getRole())&&!order.getCustomer().getId().equals(user.getId()))return ResponseEntity.status(403).body(Map.of("error","Anda tidak memiliki akses ke percakapan pesanan ini."));
        return ResponseEntity.ok(chatMessages.findByOrder_IdOrderByCreatedAtAsc(orderId).stream().map(m->Map.of(
            "id",m.getId(),"senderId",m.getSender().getId(),"senderName",m.getSender().getName(),
            "senderRole",m.getSender().getRole(),"message",m.getMessage(),"createdAt",m.getCreatedAt())).toList());
    }
    @PostMapping("/orders/{orderId}/messages")
    public ResponseEntity<?> sendMessage(@PathVariable Long orderId,@Valid @RequestBody ChatRequest r,HttpSession s){
        User user=current(s);if(user==null)return unauthorized();
        ShopOrder order=orders.findById(orderId).orElse(null);
        if(order==null)return ResponseEntity.status(404).body(Map.of("error","Pesanan tidak ditemukan."));
        if(!"ADMIN".equals(user.getRole())&&!order.getCustomer().getId().equals(user.getId()))return ResponseEntity.status(403).body(Map.of("error","Anda tidak memiliki akses ke percakapan pesanan ini."));
        ChatMessage message=chatMessages.save(new ChatMessage(order,user,r.message().trim()));
        return ResponseEntity.ok(Map.of("id",message.getId(),"senderId",user.getId(),"senderName",user.getName(),
            "senderRole",user.getRole(),"message",message.getMessage(),"createdAt",message.getCreatedAt()));
    }
    @GetMapping("/points/history") public ResponseEntity<?> points(HttpSession s){User u=current(s);if(u==null)return unauthorized();return ResponseEntity.ok(pointTx.findByUserIdOrderByCreatedAtDesc(u.getId()));}

    record ProfileRequest(@NotBlank String name,@Email @NotBlank String email,String password){}
    @PutMapping("/profile") public ResponseEntity<?> updateProfile(@Valid @RequestBody ProfileRequest r,HttpSession s){
        User u=current(s);if(u==null)return unauthorized();String email=r.email().toLowerCase().trim();
        if(users.findByEmail(email).filter(x->!x.getId().equals(u.getId())).isPresent())return ResponseEntity.badRequest().body(Map.of("error","Email sudah digunakan."));
        u.setName(r.name().trim());u.setEmail(email);if(r.password()!=null&&!r.password().isBlank()){if(r.password().length()<8)return ResponseEntity.badRequest().body(Map.of("error","Password minimal 8 karakter."));u.setPassword(encoder.encode(r.password()));}
        return ResponseEntity.ok(view(users.save(u)));
    }
    @GetMapping("/admin/stats") public ResponseEntity<?> adminStats(HttpSession s){User u=current(s);if(u==null||!"ADMIN".equals(u.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));
        List<ShopOrder> allOrders=orders.findAll();
        long revenue=allOrders.stream().filter(o->Set.of("PAID","PROCESSING","SHIPPED","COMPLETED","PAID_DEMO").contains(o.getStatus())).mapToLong(ShopOrder::getTotal).sum();
        return ResponseEntity.ok(Map.of("revenue",revenue,"orders",orders.count(),"customers",users.count(),"products",products.count(),"pending",allOrders.stream().filter(o->Set.of("PENDING_PAYMENT","PAID","PROCESSING").contains(o.getStatus())).count()));
    }
    @GetMapping("/admin/customers") public ResponseEntity<?> adminCustomers(HttpSession s){User u=current(s);if(u==null||!"ADMIN".equals(u.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));return ResponseEntity.ok(users.findAll().stream().filter(x->"CUSTOMER".equals(x.getRole())).map(x->Map.of("id",x.getId(),"name",x.getName(),"email",x.getEmail(),"points",x.getPoints(),"createdAt",x.getCreatedAt())).toList());}
    @PatchMapping("/admin/orders/{id}/status") @Transactional
    public ResponseEntity<?> setOrderStatus(@PathVariable Long id,@RequestBody Map<String,String> body,HttpSession s){
        User admin=current(s);
        if(admin==null||!"ADMIN".equals(admin.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));
        ShopOrder order=orders.findById(id).orElse(null);
        if(order==null)return ResponseEntity.notFound().build();
        String nextStatus=body==null?"":Objects.toString(body.get("status"),"");
        if(!canTransition(order.getStatus(),nextStatus))return ResponseEntity.badRequest().body(Map.of("error","Perubahan status pesanan tidak valid."));
        if("SHIPPED".equals(nextStatus)){
            String trackingNumber=Objects.toString(body.get("trackingNumber"),"").trim();
            if(trackingNumber.length()<5)return ResponseEntity.badRequest().body(Map.of("error","Nomor resi wajib diisi saat pesanan dikirim."));
            order.setTrackingNumber(trackingNumber);
            if(order.getShippedAt()==null)order.setShippedAt(LocalDateTime.now());
        }

        User customer=order.getCustomer();
        if("PENDING_PAYMENT".equals(order.getStatus())&&"PAID".equals(nextStatus)){
            int earned=order.getPointsEarned();
            if(earned>0){
                customer.setPoints(customer.getPoints()+earned);
                users.save(customer);
                pointTx.save(new PointTransaction(customer,earned,"Poin dari pesanan #"+order.getId()));
            }
        }else if("PENDING_PAYMENT".equals(order.getStatus())&&"CANCELLED".equals(nextStatus)){
            for(OrderItem item:items.findByOrder_Id(order.getId())){
                Product product=item.getProduct();
                if(product!=null){product.setStock(product.getStock()+item.getQuantity());products.save(product);}
            }
            int returned=order.getPointsUsed();
            if(returned>0){
                customer.setPoints(customer.getPoints()+returned);
                users.save(customer);
                pointTx.save(new PointTransaction(customer,returned,"Poin dikembalikan dari pesanan #"+order.getId()));
            }
        }
        order.setStatus(nextStatus);
        orders.save(order);
        return ResponseEntity.ok(Map.of("id",order.getId(),"status",order.getStatus()));
    }

    private boolean canTransition(String current,String next){
        return switch(current){
            case "PENDING_PAYMENT"->Set.of("PAID","CANCELLED").contains(next);
            case "PAID"->Set.of("PROCESSING","SHIPPED","COMPLETED").contains(next);
            case "PROCESSING"->Set.of("SHIPPED","COMPLETED").contains(next);
            case "SHIPPED"->"COMPLETED".equals(next);
            case "PAID_DEMO"->Set.of("PROCESSING","SHIPPED","COMPLETED","CANCELLED").contains(next);
            default->false;
        };
    }

    private boolean isQrisConfigured(){
        if(qrisImageUrl==null||qrisImageUrl.isBlank())return false;
        if(qrisImageUrl.startsWith("/"))return resourceLoader.getResource("classpath:/static"+qrisImageUrl).exists();
        return qrisImageUrl.startsWith("https://")||qrisImageUrl.startsWith("http://");
    }

    @GetMapping("/admin/orders") public ResponseEntity<?> adminOrders(HttpSession s){User u=current(s);if(u==null||!"ADMIN".equals(u.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));return ResponseEntity.ok(orders.findAll().stream().map(o -> Map.of(
            "id",o.getId(),"customerName",o.getCustomer().getName(),"customerEmail",o.getCustomer().getEmail(),
            "subtotal",o.getSubtotal(),"discount",o.getDiscount(),"total",o.getTotal(),
            "pointsEarned",o.getPointsEarned(),"status",o.getStatus(),"trackingNumber",o.getTrackingNumber()==null?"":o.getTrackingNumber(),
            "shippingMethod",o.getShippingMethod()==null?"JNE":o.getShippingMethod(),"shippingCost",o.getShippingCost(),
            "shippedAt",o.getShippedAt()==null?"":o.getShippedAt(),"createdAt",o.getCreatedAt())).toList());}
    @PostMapping("/admin/products") public ResponseEntity<?> createProduct(@RequestBody Product p,HttpSession s){User u=current(s);if(u==null||!"ADMIN".equals(u.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));return ResponseEntity.ok(products.save(p));}
    @PutMapping("/admin/products/{id}") public ResponseEntity<?> updateProduct(@PathVariable Long id,@RequestBody Product body,HttpSession s){User u=current(s);if(u==null||!"ADMIN".equals(u.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));Product p=products.findById(id).orElse(null);if(p==null)return ResponseEntity.notFound().build();p.setName(body.getName());p.setDescription(body.getDescription());p.setPrice(body.getPrice());p.setStock(body.getStock());p.setCategory(body.getCategory());p.setImageUrl(body.getImageUrl());return ResponseEntity.ok(products.save(p));}
    @DeleteMapping("/admin/products/{id}") public ResponseEntity<?> deleteProduct(@PathVariable Long id,HttpSession s){User u=current(s);if(u==null||!"ADMIN".equals(u.getRole()))return ResponseEntity.status(403).body(Map.of("error","Khusus admin."));Product p=products.findById(id).orElse(null);if(p==null)return ResponseEntity.notFound().build();p.setActive(false);products.save(p);return ResponseEntity.ok(Map.of("message","Produk dinonaktifkan."));}
}
