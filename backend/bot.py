import os
from aiogram import Bot, Dispatcher, types
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, MenuButtonWebApp, WebAppInfo
from dotenv import load_dotenv

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://example.com")  # Render'ga qo'ygach haqiqiy havola yoziladi

bot = Bot(token=BOT_TOKEN)
dp = Dispatcher()


@dp.message(CommandStart())
async def cmd_start(message: types.Message):
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="♟ O'yinni boshlash (UzChess Arena)",
                    web_app=WebAppInfo(url=WEBAPP_URL),
                )
            ]
        ]
    )
    await message.answer(
        f"Assalomu alaykum, <b>{message.from_user.first_name}</b>! 👋\n\n"
        "♟ <b>UzChess Arena</b> platformasiga xush kelibsiz!\n\n"
        "• ⚡ 1, 3, 5 va 10 daqiqalik partiyalar\n"
        "• 🤖 400 dan 3000+ (Super-GM) gacha AI botlar\n"
        "• ⚔️ Jonli raqiblar bilan Online 1v1\n"
        "• 🏆 ELO reyting jadvali va Global Chat\n\n"
        "O'ynash uchun pastdagi tugmani bosing 👇",
        parse_mode="HTML",
        reply_markup=keyboard,
    )


async def start_bot():
    if not BOT_TOKEN or BOT_TOKEN == "SIZNING_BOT_TOKENINGIZ":
        print("⚠️ BOT_TOKEN kiritilmagan, bot ishga tushirilmadi.")
        return
    try:
        if WEBAPP_URL.startswith("https://"):
            await bot.set_chat_menu_button(
                menu_button=MenuButtonWebApp(
                    text="♟ O'ynash",
                    web_app=WebAppInfo(url=WEBAPP_URL),
                )
            )
        print("🤖 Telegram Bot ishga tushdi!")
        await dp.start_polling(bot)
    except Exception as e:
        print(f"⚠️ Bot xatoligi: {e}")