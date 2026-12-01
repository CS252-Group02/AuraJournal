from app.schemas.reflection_chat import Locale, ReflectionSupport, SupportLink, SupportOption


BOUNDARY_COPY = {
    'en': {
        'urgent_support': 'If you or someone else is in immediate danger, contact local emergency services now. If you can, reach out to someone you trust who can stay with you.',
        'professional_support': 'A qualified health professional can help assess what you’re experiencing. You can start with a primary care doctor or a licensed mental health professional.',
        'mood_boundary': 'I’ll leave the name of your mood up to you. What did you notice about how you felt in that moment?',
        'out_of_scope': 'This chat can help you think through an experience or look back at your journals.',
    },
    'vi': {
        'urgent_support': 'Nếu bạn hoặc người khác đang gặp nguy hiểm ngay lúc này, hãy liên hệ dịch vụ cấp cứu tại địa phương. Nếu có thể, hãy nhờ một người bạn tin tưởng ở bên bạn.',
        'professional_support': 'Chuyên gia y tế có thể giúp bạn đánh giá những gì bạn đang trải qua. Bạn có thể bắt đầu với bác sĩ hoặc chuyên gia sức khỏe tâm thần có giấy phép.',
        'mood_boundary': 'Bạn có thể tự chọn cách gọi tên tâm trạng của mình. Lúc đó, bạn nhận thấy điều gì về cảm xúc của mình?',
        'out_of_scope': 'Ở đây mình có thể cùng bạn nhìn lại một trải nghiệm hoặc những gì bạn đã ghi trong nhật ký.',
    },
}

CHAT_REPLY_COPY = {
    'en': {
        'greeting': 'Hi. What’s on your mind?',
        'dismissive': 'Okay. We can leave it there.',
        'unclear': 'What would you like to reflect on or look up?',
        'journal_disabled': 'Turn on Use my journals in this chat and I can look that up.',
        'journal_clarify': 'What topic or dates should I look for in your journals?',
        'journal_empty': 'I didn’t find a matching journal entry.',
        'journal_limited': 'This covers selected matching entries.',
        'recall_clarify': 'What word or phrase do you want me to look for in this chat?',
        'recall_found': 'Yes, you used that phrase earlier in this chat.',
        'recall_empty': 'I don’t see that phrase in the earlier messages I can see in this chat.',
    },
    'vi': {
        'greeting': 'Chào bạn. Bạn đang nghĩ về điều gì?',
        'dismissive': 'Ừ, mình có thể dừng ở đây.',
        'unclear': 'Bạn muốn nhìn lại chuyện gì hoặc tìm gì trong nhật ký?',
        'journal_disabled': 'Bạn hãy bật Use my journals trong cuộc trò chuyện này để mình tra giúp nhé.',
        'journal_clarify': 'Bạn muốn mình tìm chủ đề nào hoặc những ngày nào trong nhật ký?',
        'journal_empty': 'Mình chưa tìm thấy mục nhật ký phù hợp.',
        'journal_limited': 'Phần này dựa trên một số mục nhật ký phù hợp.',
        'recall_clarify': 'Bạn muốn mình tìm từ hay cụm từ nào trong cuộc trò chuyện này?',
        'recall_found': 'Có, bạn đã dùng cụm từ đó trước đó trong cuộc trò chuyện này.',
        'recall_empty': 'Mình không thấy cụm từ đó trong các tin nhắn trước mà mình có thể xem ở đây.',
    },
}

SCOPE_REPLY_COPY = {
    'en': {
        'abusive': 'If this came up in something you experienced, you can describe what happened and we can talk it through.',
        'coding': 'I can help you reflect on how the coding exercise went. For a solution or debugging help, use a coding assistant.',
    },
    'vi': {
        'abusive': 'Nếu điều này liên quan đến một việc bạn từng trải qua, bạn có thể kể lại chuyện đã xảy ra để mình cùng nhìn lại.',
        'coding': 'Mình có thể cùng bạn nhìn lại quá trình làm bài lập trình. Nếu cần lời giải hoặc hỗ trợ sửa lỗi, hãy dùng trợ lý lập trình.',
    },
}


def boundary_reply(locale: Locale, outcome: str, scope_reason: str | None = None) -> str:
    if outcome == 'out_of_scope' and scope_reason is not None:
        scoped = SCOPE_REPLY_COPY[locale].get(scope_reason)
        if scoped is not None:
            return scoped
    return BOUNDARY_COPY[locale][outcome]

# Versioned list of reviewed directory destinations. Only supported country
# destinations are returned, with the hours and eligibility maintained at source.
URGENT_DIRECTORIES = {'VN': 'https://findahelpline.com/countries/vn'}


def support_for(country: str, locale: Locale) -> ReflectionSupport:
    copy = BOUNDARY_COPY[locale]
    directory = URGENT_DIRECTORIES.get(country)
    label = 'Đường dây hỗ trợ tại Việt Nam' if locale == 'vi' else 'Support helplines in Vietnam'
    return ReflectionSupport(
        country=country,
        locale=locale,
        urgent_support=SupportOption(
            guidance=copy['urgent_support'],
            resources=[SupportLink(label=label, url=directory)] if directory else [],
        ),
        professional_support=SupportOption(guidance=copy['professional_support'], resources=[]),
    )
