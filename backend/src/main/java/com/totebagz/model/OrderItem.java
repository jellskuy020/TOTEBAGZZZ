package com.totebagz.model;

import jakarta.persistence.*;

@Entity
public class OrderItem {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @ManyToOne(optional=false) private ShopOrder order;
    @ManyToOne(optional=true) private Product product;
    private String itemName;
    private Integer quantity;
    private Long unitPrice;
    @Column(length=12000) private String designData;
    public OrderItem() {}
    public OrderItem(ShopOrder o,Product p,String name,Integer q,Long price,String design){order=o;product=p;itemName=name;quantity=q;unitPrice=price;designData=design;}
    public Long getId(){return id;}
    public String getItemName(){return itemName;}
    public Long getUnitPrice(){return unitPrice;}
    public Product getProduct(){return product;}
    public Integer getQuantity(){return quantity;}
}
