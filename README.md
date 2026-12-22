# سباق 🏎️
لعبة سباق عربيات مالتيبلير للكمبيوتر (Three.js): دراعات أو كيبورد، split screen لحد 4، وأونلاين بكود غرفة.

## تلعب
افتح `dist/sebaq.html` في Chrome أو Edge. (اللعب الأوفلاين مش محتاج نت.)

## تعدّل
    npm install
    npm run build     # يطلع dist/sebaq.html
    npm test          # محاكاة الفيزيا والمنافسين

| الملف | فيه إيه |
|---|---|
| src/car.js | الفيزيا |
| src/tracks.js | شكل الحلبات |
| src/world.js | المناظر |
| src/carmodel.js | شكل العربية |
| src/net.js | الأونلاين (PeerJS) |
| src/main.js | القوايم والسباق |
