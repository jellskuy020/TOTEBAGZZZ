package com.totebagz.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity @Table(name="shop_orders")
public class ShopOrder {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @ManyToOne(optional=false) private User customer;
    @Column(nullable=false) private Long subtotal;
    @Column(nullable=false) private Long discount;
    @Column(nullable=false) private Long total;
    @Column(nullable=false) private Integer pointsEarned;
    @Column(nullable=false) private Integer pointsUsed;
    @Column(nullable=false) private String status = "PENDING_PAYMENT";
    private String shippingAddress;
    private String shippingMethod;
    private Long shippingCost;
    private String trackingNumber;
    private LocalDateTime shippedAt;
    private LocalDateTime createdAt = LocalDateTime.now();
    public ShopOrder() {}
    public ShopOrder(User u,Long s,Long d,Long t,Integer e,Integer used,String address){customer=u;subtotal=s;discount=d;total=t;pointsEarned=e;pointsUsed=used;shippingAddress=address;}
    public ShopOrder(User u,Long s,Long d,Long t,Integer e,Integer used,String address,String shippingMethod,Long shippingCost){this(u,s,d,t,e,used,address);this.shippingMethod=shippingMethod;this.shippingCost=shippingCost;}
    public Long getId(){return id;} public User getCustomer(){return customer;} public Long getSubtotal(){return subtotal;}
    public Long getDiscount(){return discount;} public Long getTotal(){return total;} public Integer getPointsEarned(){return pointsEarned;}
    public Integer getPointsUsed(){return pointsUsed;} public String getStatus(){return status;} public void setStatus(String v){status=v;}
    public String getShippingAddress(){return shippingAddress;} public LocalDateTime getCreatedAt(){return createdAt;}
    public String getShippingMethod(){return shippingMethod;} public void setShippingMethod(String shippingMethod){this.shippingMethod=shippingMethod;}
    public Long getShippingCost(){return shippingCost;} public void setShippingCost(Long shippingCost){this.shippingCost=shippingCost;}
    public String getTrackingNumber(){return trackingNumber;} public void setTrackingNumber(String trackingNumber){this.trackingNumber=trackingNumber;}
    public LocalDateTime getShippedAt(){return shippedAt;} public void setShippedAt(LocalDateTime shippedAt){this.shippedAt=shippedAt;}
}
