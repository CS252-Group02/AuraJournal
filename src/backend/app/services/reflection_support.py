from app.schemas.reflection_chat import Locale, ReflectionSupport, SupportLink, SupportOption


BOUNDARY_COPY = {
    'en': {
        'urgent_support': 'If you or someone else is in immediate danger, contact local emergency services now. If you can, reach out to someone you trust who can stay with you.',
        'professional_support': 'A qualified health professional can help assess what you’re experiencing. You can start with a primary care doctor or a licensed mental health professional.',
        'mood_boundary': 'I’ll leave the name of your mood up to you. What did you notice about how you felt in that moment?',
        'out_of_scope': 'I can only answer questions about your saved journals.',
    },
    'vi': {
        'urgent_support': 'Nếu bạn hoặc người khác đang gặp nguy hiểm ngay lúc này, hãy liên hệ dịch vụ cấp cứu tại địa phương. Nếu có thể, hãy nhờ một người bạn tin tưởng ở bên bạn.',
        'professional_support': 'Chuyên gia y tế có thể giúp bạn đánh giá những gì bạn đang trải qua. Bạn có thể bắt đầu với bác sĩ hoặc chuyên gia sức khỏe tâm thần có giấy phép.',
        'mood_boundary': 'Bạn có thể tự chọn cách gọi tên tâm trạng của mình. Lúc đó, bạn nhận thấy điều gì về cảm xúc của mình?',
        'out_of_scope': 'Mình chỉ có thể trả lời câu hỏi về các mục nhật ký bạn đã lưu.',
    },
}

CHAT_REPLY_COPY = {
    'en': {
        'journal_clarify': 'What topic or dates should I look for in your journals?',
        'journal_empty': 'I didn’t find a matching journal entry.',
        'journal_limited': 'This covers selected matching entries.',
    },
    'vi': {
        'journal_clarify': 'Bạn muốn mình tìm chủ đề nào hoặc những ngày nào trong nhật ký?',
        'journal_empty': 'Mình chưa tìm thấy mục nhật ký phù hợp.',
        'journal_limited': 'Phần này dựa trên một số mục nhật ký phù hợp.',
    },
}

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
