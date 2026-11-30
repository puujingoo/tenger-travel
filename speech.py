# =====================================================
# Яриаг текст болгох: Chimege API (docs.api.chimege.com)
# Token зөвхөн энд, сервер дээр хэрэглэгдэнэ: хөтөч рүү хэзээ ч очихгүй.
# =====================================================

import urllib.error
import urllib.request

from config import CHIMEGE_TOKEN, open_https

CHIMEGE_URL = "https://api.chimege.com/v1.2/transcribe"
MAX_BYTES = 3 * 1024 * 1024   # Chimege-ийн дээд хэмжээ: 3MB
MIN_BYTES = 50 * 1024         # Chimege-ийн доод хэмжээ (WAV): 50KB


class SpeechError(Exception):
    """Хэрэглэгчид харуулах ойлгомжтой алдааны мессежтэй алдаа."""


# Chimege-ийн алдааны кодыг энгийн монгол тайлбар болгоно
USER_MESSAGES = {
    "2001": "Бичлэг хэт урт байна. Богино асуулт хэлээд дахин оролдоно уу.",
    "2002": "Бичлэг хэт богино байна. Арай удаан ярина уу.",
    "2003": "Бичлэг хэт богино байна. Арай удаан ярина уу.",
}


def is_enabled():
    return bool(CHIMEGE_TOKEN)


def looks_like_wav(audio):
    return len(audio) > 44 and audio[:4] == b"RIFF" and audio[8:12] == b"WAVE"


def transcribe(audio):
    """WAV бичлэгийг Chimege руу илгээж, монгол текст буцаана."""
    if not is_enabled():
        raise SpeechError("Дуугаар асуух боломж одоогоор идэвхгүй байна.")
    if not looks_like_wav(audio):
        raise SpeechError("Бичлэгийн формат буруу байна.")
    if len(audio) > MAX_BYTES:
        raise SpeechError(USER_MESSAGES["2001"])
    if len(audio) < MIN_BYTES:
        raise SpeechError(USER_MESSAGES["2002"])

    request = urllib.request.Request(CHIMEGE_URL, data=audio, method="POST", headers={
        "Content-Type": "application/octet-stream",
        "Token": CHIMEGE_TOKEN,
        "Punctuate": "true",       # цэг, таслал автоматаар тавина
    })
    try:
        with open_https(request, timeout=30) as response:
            text = response.read().decode("utf-8").strip()
    except urllib.error.HTTPError as error:
        code = error.headers.get("Error-Code", "")
        # Token-ы алдаа (1000-1003) зэргийг зөвхөн серверийн логт бичнэ, зочинд дэлгэрэнгүй харуулахгүй
        print(f"Chimege алдаа: HTTP {error.code}, Error-Code {code}")
        raise SpeechError(USER_MESSAGES.get(code, "Яриаг таньж чадсангүй. Дахин оролдоно уу.")) from error
    except urllib.error.URLError as error:
        print("Chimege холболтын алдаа:", error)
        raise SpeechError("Яриа таних үйлчилгээтэй холбогдож чадсангүй. Дахин оролдоно уу.") from error

    if not text:
        raise SpeechError("Яриа сонсогдсонгүй. Микрофондоо ойртож дахин ярина уу.")
    return text
