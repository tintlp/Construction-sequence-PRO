import streamlit as st
import google.generativeai as genai

# Cài đặt giao diện
st.set_page_config(page_title="App AI Của Tôi", page_icon="🤖")
st.title("🤖 Trợ lý AI Thông Minh")

# Lấy "chìa khóa" (API Key) - Hệ thống sẽ tự đọc chìa khóa bạn nhập ở Bước 4
api_key = st.secrets["GEMINI_API_KEY"]
genai.configure(api_key=api_key)

# Gọi "não bộ" của Google AI
model = genai.GenerativeModel('gemini-2.5-flash')

# Tạo ô nhập chữ cho người dùng
user_input = st.text_input("Bạn muốn hỏi AI điều gì?")

# Hành động khi người dùng bấm nút "Gửi"
if st.button("Gửi"):
    if user_input:
        with st.spinner("AI đang suy nghĩ..."):
            response = model.generate_content(user_input)
            st.success("Câu trả lời:")
            st.write(response.text)
    else:
        st.warning("Vui lòng nhập câu hỏi trước khi gửi!")
