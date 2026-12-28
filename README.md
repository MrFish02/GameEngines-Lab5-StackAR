# ЛР5 — Stack AR

Расширенная версия Stack с дополненной реальностью. Цель: уложить 30 блоков за 120 секунд. Башня строится из пересечений движущихся плит; при промахе раунд завершается. На Android отдельное приложение на WebView или явно запущенном локальном Chrome; ARCore не нужен.

## Запуск
**Веб:** Node.js 20.19+ или 22.12+, из папки `web` выполнить `npm ci`, затем `npm run dev` и открыть адрес Vite. Веб-камера требует HTTPS или localhost; обычный 3D режим работает без камеры. Сборка `npm run build` создаёт `web/dist`.

**Android:** Linux, Python 3, JDK, Android SDK API 35 и build-tools 35.0.1. Установить ANDROID_SDK_ROOT, затем сформировать ZIP из содержимого `web/dist` и включить копию THREE-LICENSE.txt как файл в корне ZIP (не из подпапки):
```sh
cd web
npm ci
npm run build
cp ../THREE-LICENSE.txt dist/
(cd dist && zip -rq ../../StackAR_WebAssets.zip .)
cd ..
python3 android/build.py --web-zip StackAR_WebAssets.zip --sha256 "$(sha256sum StackAR_WebAssets.zip | cut -d' ' -f1)" --out Release
```
Подпись разработки генерируется локально; APK и закрытый ключ не входят в репозиторий.

## Управление
Пробел, тап по экрану или кнопка «Поставить» фиксирует плиту. Escape / «Пауза» — пауза; R / «Сначала» — новый раунд. Для AR открой `web/public/StackMarker.png` на втором экране или распечатай с белой рамкой, затем наведи камеру на квадрат. При потере метки время и укладка останавливаются.

## Структура и проверки
- `web/src/rules.mjs`: правила, пересечения, скорость, счёт, таймаут.
- `web/src/main.mjs`: Three.js, меню, управление, визуализация, локальный рекорд.
- `web/src/marker/`: MarkerCamera + MarkerVision, обработка видеокадров и оценка положения метки.
- `android/`: AndroidManifest, Java-оболочка WebView/loopback, ресурсы и воспроизводимая сборка.
- `cd web && npm test`: независимые тесты правил (5/5 ранее прошли).
- `cd web && npm run build && npm run qa`: браузерный smoke-тест; при необходимости укажи CHROME_PATH. Ранее проверены запуск, укладка, пауза, рестарт, проигрыш, захват и потеря синтетической метки. Реальная камера смартфона и Android WebView на физическом устройстве пока не проверены.
