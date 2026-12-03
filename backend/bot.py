import asyncio
import os
from aiogram import Bot, Dispatcher, F, types
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    WebAppInfo,
)
from dotenv import load_dotenv

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
# GitHub Pages yoki Render Web Service havolangizni .env ga WEBAPP_URL qilib yozing
# Masalan: https://shohruhabdumavlonov892-prog.github.io/shaxmat-arena/frontend/
WEBAPP_URL = os.getenv(
    "WEBAPP_URL",
    "https://shohruhabdumavlonov892-prog.github.io/shaxmat-arena/frontend/",
).strip()
BOT_USERNAME = os.getenv("BOT_USERNAME", "shaxmatarena_bot").strip().lstrip("@")
CHANNEL_USERNAME = os.getenv("CHANNEL_USERNAME", "").strip().lstrip("@")

if not BOT_TOKEN:
    raise RuntimeError("BOT_TOKEN topilmadi! .env faylga BOT_TOKEN ni kiriting.")

bot = Bot(
    token=BOT_TOKEN,
    default=DefaultBotProperties(parse_mode=ParseMode.HTML),
)
dp = Dispatcher()


def build_webapp_url(mode: str = "chess", invite_code: str | None = None) -> str:
    sep = "&" if "?" in WEBAPP_URL else "?"
    url = f"{WEBAPP_URL}{sep}mode={mode}"
    if invite_code:
        url += f"&invite={invite_code}"
    return url


def main_menu_keyboard(user_id: int) -> InlineKeyboardMarkup:
    invite_link = f"https://t.me/{BOT_USERNAME}?startapp=inv_{user_id}"
    rows = [
        [
            InlineKeyboardButton(
                text="♟ Shaxmat boshlash",
                web_app=WebAppInfo(url=build_webapp_url("chess")),
            ),
            InlineKeyboardButton(
                text="⚫ Shashka boshlash",
                web_app=WebAppInfo(url=build_webapp_url("checkers")),
            ),
        ],
        [
            InlineKeyboardButton(
                text="👥 Do‘stni taklif qilish",
                url=f"https://t.me/share/url?url={invite_link}&text=Shaxmat%20Arena%20da%20birga%20o%27ynaymiz!",
            ),
            InlineKeyboardButton(
                text="🎁 Kunlik bonus",
                callback_data="daily_bonus",
            ),
        ],
        [
            InlineKeyboardButton(
                text="🏆 Reyting & Vazifalar",
                web_app=WebAppInfo(url=build_webapp_url("chess")),
            ),
        ],
    ]
    if CHANNEL_USERNAME:
        rows.append(
            [
                InlineKeyboardButton(
                    text="📢 Kanalga qo‘shilish",
                    url=f"https://t.me/{CHANNEL_USERNAME}",
                )
            ]
        )
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def is_channel_member(user_id: int) -> bool:
    if not CHANNEL_USERNAME:
        return True
    try:
        member = await bot.get_chat_member(chat_id=f"@{CHANNEL_USERNAME}", user_id=user_id)
        return member.status in {"member", "administrator", "creator"}
    except Exception:
        return True


@dp.message(CommandStart())
async def cmd_start(message: types.Message):
    user = message.from_user
    name = user.first_name if user and user.first_name else "O‘yinchi"
    payload = ""
    if message.text and len(message.text.split(maxsplit=1)) > 1:
        payload = message.text.split(maxsplit=1)[1].strip()

    extra_note = ""
    if payload.startswith("inv_"):
        inviter_id = payload.replace("inv_", "", 1)
        extra_note = f"\n🤝 <b>Do‘st taklifi qabul qilindi</b> (ID: <code>{inviter_id}</code>). O‘yinni hoziroq boshlang!"

    text = (
        f"Assalomu alaykum, <b>{name}</b>! 👋\n\n"
        f"<b>Shaxmat Arena</b> — Telegram ichida <b>Shaxmat</b> va <b>Shashka</b> o‘ynash platformasi.{extra_note}\n\n"
        f"• <b>1 bosishda o‘yin:</b> Shaxmat yoki Shashka rejimini tanlang\n"
        f"• <b>Do‘stlar bilan duel:</b> Havola yuboring va darhol o‘ynang\n"
        f"• <b>ELO reyting:</b> G‘alaba qozoning va reytingda ko‘tariling"
    )

    try:
        await bot.set_chat_menu_button(
            chat_id=message.chat.id,
            menu_button=MenuButtonWebApp(
                text="O‘ynash",
                web_app=WebAppInfo(url=build_webapp_url("chess")),
            ),
        )
    except Exception:
        pass

    await message.answer(text, reply_markup=main_menu_keyboard(user.id if user else 0))


@dp.callback_query(F.data == "daily_bonus")
async def on_daily_bonus(callback: types.CallbackQuery):
    user_id = callback.from_user.id
    if not await is_channel_member(user_id):
        await callback.answer(
            "Avval kanalga obuna bo‘ling, keyin bonusni oling!",
            show_alert=True,
        )
        return

    await callback.answer("🎁 +50 bonus ball hisobingizga qo‘shildi! Bugungi vazifa: 2 ta o‘yin o‘ynang.", show_alert=True)


async def main():
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
