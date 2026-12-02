package com.totebagz.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
public class ChatMessage {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @ManyToOne(optional=false) private ShopOrder order;
    @ManyToOne(optional=false) private User sender;
    @Column(nullable=false,length=2000) private String message;
    private LocalDateTime createdAt=LocalDateTime.now();

    public ChatMessage(){}
    public ChatMessage(ShopOrder order,User sender,String message){this.order=order;this.sender=sender;this.message=message;}
    public Long getId(){return id;}
    public ShopOrder getOrder(){return order;}
    public User getSender(){return sender;}
    public String getMessage(){return message;}
    public LocalDateTime getCreatedAt(){return createdAt;}
}
