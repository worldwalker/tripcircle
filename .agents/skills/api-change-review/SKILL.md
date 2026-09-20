---
name: api-change-review
description: API o'zgarishlarini MVC buzilishlari, yetishmaydigan avtorizatsiya, xavfli MongoDB yozuvlari, zaif validatsiya va javob orqali ichki ma'lumot chiqib ketishi bo'yicha tekshiradi. API o'zgarishini ko'rib chiqish yoki audit qilish so'ralganda foydalaning. Faqat frontend tekshiruvi yoki tekshiruvsiz yangi funksiya yozish uchun ishlatmang.
---

# API o'zgarishini tekshirish

Foydalanuvchi tuzatishni aniq so'ramasa, fayllarni o'zgartirmang. Faqat mavjud o'zgarishni tekshiring.

## O'zgarishlar doirasini aniqlash

Foydalanuvchi fayllar yoki Git oralig'ini ko'rsatgan bo'lsa, o'sha doirani tekshiring. Aks holda quyidagilarni ko'ring:

```bash
git status --short
git diff -- server
git diff --cached -- server
```

O'zgargan API fayllarini, ularning chaqiruvchilarini, ma'lumot oqimini va javob formatini tushunish uchun kerakli bog'liq kodni o'qing. `server/` ichidagi tegishli yangi fayllarni ham tekshiring. API o'zgarishi topilmasa, bu haqda yozing va to'xtang.

## Tekshiruv mezonlari

Quyidagi mezonlarni faqat o'zgarishga aloqador joylarda qo'llang:

- Route fayllari middleware tanlaydi va controller metodini chaqiradi. Ularda biznes qoidalari yoki MongoDB bilan ishlaydigan kod bo'lmasligi kerak.
- Controller HTTP kirish ma'lumotini talqin qiladi va status kodini tanlaydi. Ma'lumotlar bazasi amallari va qayta ishlatiladigan domen validatsiyasi modelda bo'lishi kerak.
- Model trip o'qish va yozish amallarini autentifikatsiyadan o'tgan a'zoga cheklashi kerak. Request body orqali kelgan email yoki foydalanuvchi ID sini kirish huquqi isboti sifatida qabul qilmang.
- API qaytaradigan trip hujjati view serializatoridan o'tishi kerak. MongoDB ID, a'zolar emaili, sessiya ma'lumoti yoki boshqa ichki maydonlarni oshkor qilmang.
- Matnlarni `trim` dan keyin tekshiring. Uzunlik va format chegaralarini qo'llang. Server belgilagan variantlar ro'yxatiga kirmaydigan qiymatlarni rad eting.
- Parallel so'rovlar ma'lumot yo'qotishiga olib kelishi mumkin bo'lsa, atomar MongoDB amallarini tanlang. Massivni o'qib, nusxalab, to'liq almashtiradigan yozuvlarni belgilang. `$push`, `$pull` yoki boshqa aniq yangilash operatori parallel o'zgarishlarni saqlab qolishi mumkinligini tekshiring.
- O'zgarish API shartnomasini ataylab yangilamasa, loyihadagi javob formatlari va xato statuslari saqlanishi kerak.
- Trip topilmasligi, autentifikatsiyasiz so'rov, noto'g'ri kirish ma'lumoti, eskirgan ma'lumot va parallel yangilash holatlarini tekshiring.

Formatlash didini, o'zgarishga aloqasi yo'q eski muammolarni yoki aniq buzilish holati bilan asoslanmagan taxminiy xavflarni topilma sifatida yozmang.

## Natijani yozish

Topilmalarni xavf darajasi bo'yicha yuqoridan pastga tartiblang. Har bir topilmada quyidagilar bo'lsin:

- Fayl va qator
- Aniq buzilish holati
- O'zgargan kod nega bunga yo'l qo'yishi
- Eng kichik maqbul tuzatish

Topilmalardan keyin taxminlar va tekshirilmay qolgan jihatlarni yozing. Muammo topilmasa, buni aniq ayting va nimalarni tekshirganingizni sanang.
