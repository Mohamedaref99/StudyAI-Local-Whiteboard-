import os
import shutil
from typing import Optional
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from ai_service import (
    generate_lesson_from_voice,
    generate_studdy_lesson,
    summarize_lecture_audio,
    synthesize_human_voice,
)

app = FastAPI(title="StuddyAI Local Whiteboard")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "uploads"))
FRONTEND_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend"))
os.makedirs(UPLOAD_DIR, exist_ok=True)


class TTSRequest(BaseModel):
    text: str
    tutor: str = "shakir"
    lang: str = "auto"
    rate: float = 1.0


@app.post("/api/tts")
async def tts_endpoint(req: TTSRequest):
    try:
        mp3_bytes = await synthesize_human_voice(
            text=req.text,
            tutor=req.tutor,
            lang_hint=req.lang,
            rate=req.rate,
        )
        return Response(content=mp3_bytes, media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/teach")
async def teach_endpoint(
    prompt: str = Form("اشرح لي هذا الملف خطوة بخطوة على الصبورة ثم لخصه"),
    mode: str = Form("Topic"),
    tutor: str = Form("shakir"),
    lang: str = Form("auto"),
    context: str = Form(""),
    file: Optional[UploadFile] = File(None),
):
    file_path = None
    try:
        if file and file.filename:
            file_path = os.path.join(UPLOAD_DIR, file.filename)
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(file.file, buffer)

        lesson = generate_studdy_lesson(
            file_path=file_path,
            mime_type=file.content_type if file else None,
            user_prompt=prompt,
            mode=mode,
            tutor=tutor,
            preferred_lang=lang,
            conversation_context=context,
        )
        return {"status": "success", "lesson": lesson}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if file_path and os.path.exists(file_path):
            os.remove(file_path)


@app.post("/api/voice-teach")
async def voice_teach_endpoint(
    audio: UploadFile = File(...),
    mode: str = Form("Topic"),
    tutor: str = Form("shakir"),
    lang: str = Form("auto"),
    context: str = Form(""),
    file: Optional[UploadFile] = File(None),
):
    audio_path = os.path.join(UPLOAD_DIR, audio.filename or "student_voice.webm")
    file_path = None
    try:
        with open(audio_path, "wb") as buffer:
            shutil.copyfileobj(audio.file, buffer)

        if file and file.filename:
            file_path = os.path.join(UPLOAD_DIR, file.filename)
            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(file.file, buffer)

        lesson = generate_lesson_from_voice(
            audio_path=audio_path,
            audio_mime=audio.content_type or "audio/webm",
            file_path=file_path,
            file_mime=file.content_type if file else None,
            mode=mode,
            tutor=tutor,
            preferred_lang=lang,
            conversation_context=context,
        )
        return {"status": "success", "lesson": lesson}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if os.path.exists(audio_path):
            os.remove(audio_path)
        if file_path and os.path.exists(file_path):
            os.remove(file_path)


@app.post("/api/summarize-lecture")
async def summarize_lecture(audio: UploadFile = File(...)):
    audio_path = os.path.join(UPLOAD_DIR, audio.filename)
    with open(audio_path, "wb") as buffer:
        shutil.copyfileobj(audio.file, buffer)

    try:
        summary = summarize_lecture_audio(
            audio_path=audio_path,
            mime_type=audio.content_type or "audio/webm",
        )
        return {"status": "success", "summary": summary}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if os.path.exists(audio_path):
            os.remove(audio_path)


app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")