# The 00:00

A film of 2 minutes 24 seconds for eu-einvoice, made on 31 December 2026, the last evening before the rules it is about.

## Where it comes from

At midnight the rules for invoices change in four countries at once: Germany, Poland, Croatia and Slovakia. That is a real minute on a real clock. A film about e-invoicing usually shows a dashboard. This one has a train to catch.

People cross half of Europe without showing a passport. An invoice can't. Each country stops it and wants something else, and what they want is odd enough to be funny without anybody making it up:

- Germany wants a name and a phone number. (BR-DE-5, BR-DE-6)
- France wants a page for people and the same invoice hidden inside it for machines. (Factur-X)
- Croatia wants a product number for coffee. Roasted coffee is 10.83.11. (KPD 2025)
- Romania doesn't accept "București". It wants SECTOR1, in capitals. (BR-RO-101)
- Poland wrote its own form with its own code. (KSeF, FA(3))

So the traveller is one invoice: a menu, six kilos of coffee, three cookbooks, one small red suitcase.

## Why it looks like this

The great railway posters of the 1930s sold countries: one colour, one object far too big, one word at the bottom. Five countries, five posters, five objects. A telephone, a sheet of paper standing in the sea, a coffee cup, a city from above, a code built like a skyline.

No old poster was copied or used. The pictures are built in 3D and then printed: three inks for each surface, a grain that is sprayed instead of a gradient, a cream margin, paper underneath. `press.mjs` is the printing press.

It is 4:5 because a poster is upright, and so is the phone it will be seen on.

## Everything on screen is real

`invoices.ts` lets the engine write the same invoice for every country, and also asks it what it refuses when a country's wish is missing. The rule numbers on the posters are its answers.

- The page standing in the sea is the Factur-X PDF, and the text under water is the XML from inside it.
- The city that turns into a code is the code for this invoice. It scans, also from the finished film (`node promo/film/qr.mjs <picture>`).
- The invoice that stays on the platform is a file whose amount was raised by 18 euros. The engine answers with BR-CO-16.
- The booking office is the Studio from the website, filmed by `office.mjs` while the last line is typed and the file is saved.
- Italy and Spain run past the window because the engine doesn't write their formats.
- The seven brass plates are the bodies whose validators or schemas the tests use.

## One tune, five times

The music is worked out note by note in `sound.mjs`. There are no samples. The tune is the invoice, so every country gets the same notes from its own instrument: a clarinet with a tuba, an accordion, a tamburica, a cimbalom, a piano. When the points are set they all play it at once, and it fits. The wrong invoice plays it a semitone beside the bass. The hammer in the wheels scene plays it too, one note for each wheel.

The voice was read by ElevenLabs (George). Two readings are in `voice/`. The first one is in the film. It is calmer.

## What went wrong on the way

- The first picture of midnight was plain blue. The last carriage stood 85 metres behind the camera.
- The invoice on the balcony of that carriage hid behind the red sign. The sign got smaller, the invoice bigger.
- The close-up of the wrong invoice was mostly empty paper. The camera went closer until the table filled it.
- The small lines on the departure board could not be read on a phone. The sentences got shorter and the letters larger.
- The bass was so loud that the five tunes could not be told apart on a small speaker. It has half its volume now.
- The film opened on black. A film that starts without being asked has no time for that, so the clock is there from the first picture.
- The Studio in the browser could not make a PDF or a Polish file when the film was written. The film said it could, so it learnt both before the film was finished.
