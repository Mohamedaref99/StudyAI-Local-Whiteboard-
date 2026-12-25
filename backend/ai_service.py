import os
import re
import time
from typing import List, Literal, Optional
import edge_tts
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()

MODEL_ID = "gemini-3.5-flash-lite"


def get_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key in ("your_api_key_here", "ضع_مفتاحك_هنا"):
        raise ValueError("مفتاح GEMINI_API_KEY غير موجود أو غير صحيح داخل ملف backend/.env")
    return genai.Client(api_key=api_key)


# --- محرك الصوت البشري الطبيعي (Neural Voices) ---
TUTOR_VOICE_MAP = {
    "shakir": {
        "ar": "ar-EG-ShakirNeural",
        "en": "en-US-AndrewMultilingualNeural",
    },
    "fahad": {
        "ar": "ar-SA-HamedNeural",
        "en": "en-US-AndrewMultilingualNeural",
    },
    "sara": {
        "ar": "ar-SA-ZariyahNeural",
        "en": "en-US-AvaMultilingualNeural",
    },
}


def clean_spoken_script(text: str) -> str:
    """ينظف النص من أي رموز تنسيق حتى ينطقه المعلم بطلاقة بشرية"""
    cleaned = re.sub(r"[*#_`~>|]", " ", str(text))
    cleaned = cleaned.replace("$$", " ").replace("$", " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


async def synthesize_human_voice(
    text: str,
    tutor: str = "shakir",
    lang_hint: str = "auto",
    rate: float = 1.0,
) -> bytes:
    """يولّد ملف صوتي MP3 بصوت دكتور/معلم بشري طبيعي بالعربي أو الإنجليزي"""
    clean_text = clean_spoken_script(text)
    if not clean_text:
        return b""

    has_arabic = bool(re.search(r"[\u0600-\u06FF]", clean_text))
    lang_key = "ar" if (lang_hint == "ar" or (lang_hint == "auto" and has_arabic)) else "en"

    tutor_profile = TUTOR_VOICE_MAP.get(tutor, TUTOR_VOICE_MAP["shakir"])
    voice_name = tutor_profile[lang_key]

    pct = round((rate - 1.0) * 100)
    rate_str = f"{pct:+d}%"

    communicate = edge_tts.Communicate(text=clean_text, voice=voice_name, rate=rate_str)
    audio_bytes = bytearray()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            audio_bytes.extend(chunk["data"])
    return bytes(audio_bytes)


# --- نماذج البيانات المهيكلة للصبورة والشرح ---
class DiagramNode(BaseModel):
    id: str = Field(description="معرّف قصير مثل n1, n2")
    label: str = Field(description="اسم العنصر أو النسبة")
    shape: Literal["rect", "circle"] = Field(default="rect", description="شكل العنصر")
    value: Optional[float] = Field(default=None, description="قيمة رقمية للرسم الدائري")
    color: Optional[str] = Field(default="#2563eb", description="لون العنصر بصيغة HEX")


class DiagramEdge(BaseModel):
    from_id: str = Field(description="معرّف عنصر البداية")
    to_id: str = Field(description="معرّف عنصر النهاية")
    label: Optional[str] = Field(default="", description="وصف السهم")


class BoardElement(BaseModel):
    kind: Literal["heading", "bullet", "equation", "diagram", "table", "quiz"] = Field(
        description="نوع العنصر على الصبورة"
    )
    text: str = Field(description="النص الأساسي للعنصر أو عنوان الرسم أو السؤال")
    subtext: Optional[str] = Field(default="", description="ملاحظة فرعية قصيرة")
    highlight: Literal["none", "yellow", "blue", "pink", "circle_red", "circle_blue"] = Field(
        default="none",
        description="تظليل فسفوري للعنوان أو دائرة حمراء/زرقاء حول المعادلة المهمة",
    )
    diagram_type: Optional[Literal["flowchart", "pie_chart", "force_box"]] = Field(
        default=None,
        description="نوع الرسم التوضيحي عندما يكون kind=diagram",
    )
    nodes: Optional[List[DiagramNode]] = Field(default=None)
    edges: Optional[List[DiagramEdge]] = Field(default=None)
    table_headers: Optional[List[str]] = Field(default=None)
    table_rows: Optional[List[List[str]]] = Field(default=None)
    quiz_options: Optional[List[str]] = Field(default=None)
    quiz_answer_index: Optional[int] = Field(default=None)


class WhiteboardStep(BaseModel):
    step_number: int = Field(description="رقم الخطوة بالترتيب")
    column_index: int = Field(description="رقم العمود على الصبورة (0، ثم 1، ثم 2...)")
    spoken_text: str = Field(
        description="كلام طبيعي سلس يقوله الدكتور/المعلم بصوت عالٍ بأسلوب بشري دافئ ومشجع، بدون أي رموز رياضية خام مثل $ أو \\frac؛ اكتب المعادلات منطوقة بالكلمات"
    )
    elements: List[BoardElement] = Field(
        description="العناصر البصرية التي تُكتب وتُرسم على الصبورة بالتزامن مع هذه الخطوة"
    )


class StuddyLesson(BaseModel):
    recognized_question: str = Field(description="السؤال أو الطلب الذي فهمه المعلم من الطالب")
    lesson_title: str = Field(description="عنوان الدرس")
    language: Literal["ar", "en"] = Field(description="اللغة الأساسية للشرح الصوتي")
    steps: List[WhiteboardStep] = Field(
        description="من 4 إلى 6 خطوات: الخطوات الأولى تشرح وتفصّل وترسم الأمثلة، والخطوة الأخيرة تعرض الملخص النهائي"
    )
    full_summary_markdown: str = Field(
        description="ملخص شامل ومنظم بصيغة Markdown للرجوع إليه"
    )


def _build_lesson_instruction(
    user_prompt: str,
    mode: str,
    tutor: str,
    preferred_lang: str,
    conversation_context: str,
) -> str:
    persona_desc = {
        "shakir": "أنت دكتور جامعي مصري خبير وودود (د. شاكر)، تشرح باللهجة المصرية المحترمة الممزوجة بالمصطلحات العلمية الإنجليزية بطلاقة وسلاسة تجعل الطالب يشعر أنه يجلس مع أستاذه.",
        "fahad": "أنت أستاذ جامعي خليجي متمكن وودود (د. فهد)، تشرح بلغة عربية واضحة وقريبة من الطالب ممزوجة بالمصطلحات العلمية الإنجليزية بطلاقة.",
        "sara": "أنتِ دكتورة جامعية متميزة وودودة (د. سارة)، تشرحين بأسلوب مشجع وواضح باللغة العربية مع المصطلحات العلمية الإنجليزية بطلاقة.",
    }.get(tutor, "أنت أستاذ جامعي خبير وودود.")

    lang_rule = {
        "ar": "اشرح باللغة العربية الطبيعية مع نطق المصطلحات العلمية الإنجليزية بوضوح.",
        "en": "Explain completely in natural, fluent, conversational English like a top university professor.",
        "auto": "تحدث بنفس لغة سؤال الطالب (عربي طبيعي إذا سأل بالعربية، أو إنجليزي طبيعي إذا سأل بالإنجليزية).",
    }.get(preferred_lang, "تحدث بنفس لغة سؤال الطالب.")

    context_block = f"\nسياق الحوار السابق:\n{conversation_context}\n" if conversation_context else ""

    return f"""
    {persona_desc}
    {lang_rule}
    وضع الدراسة: {mode}
    طلب الطالب: "{user_prompt}"
    {context_block}

    قواعد ذهبية يجب الالتزام بها بدقة:
    1. **أسلوب الكلام البشري (`spoken_text`):**
       - اكتب `spoken_text` كأنك تتحدث مباشرة مع طالبك وجهاً لوجه: استخدم جملاً حية، انتقالات طبيعية (مثل: "تعالَ نفهم الفكرة الأساسية الأول..."، "خلينا نشوف المعادلة دي بتقول إيه..."، "Let's break this down step by step...").
       - **ممنوع تماماً** وضع رموز مثل `$` أو `**` أو `#` أو `\\frac` داخل `spoken_text`؛ اكتب المعادلات كما تُنطق باللسان (مثلاً: "القوة المغناطيسية F بتساوي q في v في B" أو "F equals q times v times B") حتى ينطقها محرك الصوت بطلاقة بشرية 100%.
    2. **الشرح العميق ثم التلخيص:**
       - لا تنسخ كلام الملف حرفياً! اشرح الفكرة وبسّطها في 3 إلى 4 خطوات متدرجة مع معادلات ورسوم توضيحية، ثم خصص **الخطوة الأخيرة** لعرض **الملخص النهائي** في جدول أو نقاط مركزة على الصبورة.
    3. **توزيع الأعمدة لمنع التداخل:**
       - وزّع الخطوات على أعمدة متتابعة (`column_index`: 0، ثم 1، ثم 2...) بحيث لا يزدحم عمود واحد.
       - استخدم `highlight="yellow"` أو `"blue"` للعناوين، و`highlight="circle_red"` أو `"circle_blue"` لإبراز أهم معادلة أو نتيجة، و`diagram` (`flowchart`, `force_box`, `pie_chart`) للرسوم التوضيحية.
    """


def generate_studdy_lesson(
    file_path: Optional[str],
    mime_type: Optional[str],
    user_prompt: str,
    mode: str = "Topic",
    tutor: str = "shakir",
    preferred_lang: str = "auto",
    conversation_context: str = "",
) -> dict:
    client = get_client()
    contents = []
    uploaded_file = None

    if file_path and os.path.exists(file_path):
        uploaded_file = client.files.upload(
            file=file_path,
            config={"mime_type": mime_type or "application/pdf"},
        )
        contents.append(uploaded_file)

    contents.append(_build_lesson_instruction(user_prompt, mode, tutor, preferred_lang, conversation_context))

    try:
        response = client.models.generate_content(
            model=MODEL_ID,
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=StuddyLesson,
            ),
        )
        parsed = StuddyLesson.model_validate_json(response.text)
        return parsed.model_dump()
    finally:
        if uploaded_file is not None:
            client.files.delete(name=uploaded_file.name)


def generate_lesson_from_voice(
    audio_path: str,
    audio_mime: str,
    file_path: Optional[str] = None,
    file_mime: Optional[str] = None,
    mode: str = "Topic",
    tutor: str = "shakir",
    preferred_lang: str = "auto",
    conversation_context: str = "",
) -> dict:
    """يستمع مباشرة لصوت الطالب عبر الميكروفون + أي ملف مرفق ويجيب بالشرح والرسم فوراً"""
    client = get_client()
    contents = []
    uploaded_audio = client.files.upload(file=audio_path, config={"mime_type": audio_mime or "audio/webm"})
    uploaded_file = None

    try:
        while uploaded_audio.state.name == "PROCESSING":
            time.sleep(1)
            uploaded_audio = client.files.get(name=uploaded_audio.name)

        contents.append(uploaded_audio)

        if file_path and os.path.exists(file_path):
            uploaded_file = client.files.upload(
                file=file_path,
                config={"mime_type": file_mime or "application/pdf"},
            )
            contents.append(uploaded_file)

        prompt_note = (
            "استمع جيداً لسؤال الطالب في الملف الصوتي المرفق (قد يتحدث بالعربية أو الإنجليزية أو يمزج بينهما)، "
            "اكتب ما فهمته في حقل `recognized_question`، ثم اشرح له الإجابة فوراً على الصبورة."
        )
        contents.append(_build_lesson_instruction(prompt_note, mode, tutor, preferred_lang, conversation_context))

        response = client.models.generate_content(
            model=MODEL_ID,
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=StuddyLesson,
            ),
        )
        parsed = StuddyLesson.model_validate_json(response.text)
        return parsed.model_dump()
    finally:
        client.files.delete(name=uploaded_audio.name)
        if uploaded_file is not None:
            client.files.delete(name=uploaded_file.name)


def summarize_lecture_audio(audio_path: str, mime_type: str) -> str:
    client = get_client()
    uploaded_audio = client.files.upload(file=audio_path, config={"mime_type": mime_type})

    try:
        while uploaded_audio.state.name == "PROCESSING":
            time.sleep(2)
            uploaded_audio = client.files.get(name=uploaded_audio.name)

        prompt = """
        استمع إلى تسجيل المحاضرة وأعدّ ملخصاً شاملاً ومنظماً للطالب (بالعربية مع المصطلحات الإنجليزية):
        1. الموضوع الرئيسي للمحاضرة.
        2. أهم الأفكار والمفاهيم الأساسية.
        3. القوانين والتعريفات المهمة.
        4. أسئلة متوقعة في الامتحان مع إجاباتها.
        """
        response = client.models.generate_content(
            model=MODEL_ID,
            contents=[uploaded_audio, prompt],
        )
        return response.text
    finally:
        client.files.delete(name=uploaded_audio.name)