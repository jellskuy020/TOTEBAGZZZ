package com.totebagz.repo;

import com.totebagz.model.ChatMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ChatMessageRepository extends JpaRepository<ChatMessage,Long>{
    List<ChatMessage> findByOrder_IdOrderByCreatedAtAsc(Long orderId);
}
