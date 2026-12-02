package com.totebagz.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(uniqueConstraints=@UniqueConstraint(columnNames={"order_id","product_id","customer_id"}))
public class ProductReview {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @ManyToOne(optional=false) private ShopOrder order;
    @ManyToOne(optional=false) private Product product;
    @ManyToOne(optional=false) private User customer;
    @Column(nullable=false) private Integer rating;
    @Column(nullable=false,length=1000) private String reviewText;
    private LocalDateTime createdAt=LocalDateTime.now();

    public ProductReview(){}
    public ProductReview(ShopOrder order,Product product,User customer,Integer rating,String reviewText){
        this.order=order;this.product=product;this.customer=customer;this.rating=rating;this.reviewText=reviewText;
    }
    public Long getId(){return id;}
    public Integer getRating(){return rating;}
    public String getReviewText(){return reviewText;}
    public User getCustomer(){return customer;}
    public LocalDateTime getCreatedAt(){return createdAt;}
}
