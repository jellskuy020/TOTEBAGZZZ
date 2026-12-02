package com.totebagz.repo;

import com.totebagz.model.ProductReview;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ProductReviewRepository extends JpaRepository<ProductReview,Long>{
    List<ProductReview> findByProduct_IdOrderByCreatedAtDesc(Long productId);
    Optional<ProductReview> findByOrder_IdAndProduct_IdAndCustomer_Id(Long orderId,Long productId,Long customerId);
}
