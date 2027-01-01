# Shelfkeeper: how it works

Shelfkeeper keeps a list of your books, manga, CDs and records. You add something by scanning its barcode or searching
for its title. Your list is saved in a spreadsheet in **your own Google Drive**.

**Open the app:** <https://dotmidi.github.io/book-library/>

## 1. Put it on your phone's Home Screen

1. Open the link above in **Safari** (iPhone) or **Chrome** (Android).
2. iPhone: tap **Share** (the square with an arrow), then **Add to Home Screen** → **Add**.
   Android: tap the **⋮** menu, then **Add to Home screen** or **Install app**.
3. From now on, open Shelfkeeper from its icon, like any other app.

On a computer, just bookmark the page. In Chrome or Edge you can also click the **Install** icon in the address bar.

## 2. Sign in

1. Tap **Sign in with Google** and choose your Google account.
2. Google asks whether the app may *"see, edit, create and delete only the specific Google Drive files you use with
   this app"* and *"its own configuration data"*. Tick both boxes and tap **Continue**.

   The app can **only** see the one spreadsheet it creates. It can't see your other files, email or photos.
3. The first time, the app creates a spreadsheet called **Shelfkeeper** in your Google Drive. You'll see a green
   message when it's ready. (Sheets made before the app was renamed are called **Book Library**; that's fine, and you
   can rename yours in Google Drive if you like.)

About once an hour, Google asks the app to check in again. If you see **"Your Google connection timed out"**, tap
**Reconnect**. You usually won't have to type anything. Nothing you added is lost in the meantime.

## 3. Add things

Tap **Add** at the bottom. At the top you choose **Type or search** or **Camera**; the app remembers your choice.

### Search by title

Type a title (for example *Horimiya* or *Harry Potter*) and tap **Look up**.

- Results come from Google Books, Open Library and MusicBrainz, best match first, English editions first. Each one
  shows a tag (**Book**, **CD**, **Vinyl**…) and whether it's already **In your collection**.
- **A series shows as one row** per language, with the manga and the light novel apart, and with how many volumes you have. Tap it to see every volume:
  - volumes you already have (in any edition or language) are marked and can't be ticked;
  - tick the ones you want, or tap **Select all missing**, then **Add**;
  - they're saved straight away, and **Undo** in the message at the bottom takes them out again.
- Tap a single book to get a card you can check and **Save**. **More results** shows the next ten.
- Nothing right? Tap **Add by hand** to fill in the details yourself.
- Results close when you leave the Add tab.

### With the camera (phone or laptop)

1. Choose **Camera**, tap **Start camera** and allow camera access the first time.
2. Hold the **barcode on the back** inside the frame. When it's read you hear a beep and the frame flashes green.
3. A card appears with the cover, title and author. Tap **Save**, or **Edit** to change something first.
4. The camera keeps running. Just hold up the next one.

Tip: switch on **Save automatically after each scan** to add a pile of books without tapping Save each time. You can
still tap **Undo** on any card.

### With a USB or Bluetooth barcode scanner (computer)

Open the **Add** page and scan. The scanner "types" the number into the box and it's looked up straight away.

### By typing the ISBN

Type the ISBN (the 10 or 13-digit number above or below the barcode) and press **Enter**. Dashes don't matter.

### If it isn't found

Many Dutch and Turkish books aren't in the online databases. You'll see **"No details found"**. Then either:

- A volume of a series you have: pick the series and number under **Volume of…** and tap **Save**. The app fills them in
  when it can tell, for example right after another volume.
- Tap **Fill in details**, type the title and author, and tap **Save**. Only the title is needed.
- Or tap **Save with ISBN only** and fill it in later. It gets a yellow **Needs details** label.

### Books without a barcode

On the Add page, tap **Add a book without an ISBN** and type the details.

### Already have it?

If you scan something that's already in your library, the app says so. Tap **Add another copy** if you really have two.

### CDs and vinyl

Scan the barcode on a CD or record the same way. It's looked up in MusicBrainz, a free music database, and gets the
category **CD** (or **Vinyl** when MusicBrainz says so). Books get **Novel**, **Manga** or **Comic** when the app can tell, otherwise **Book**; you can change
it to Manga, Novel and so on. If a barcode isn't a book, CD or record the app knows (single comic issues, for example),
the app says so.

### Magazines

Magazines have a barcode starting with 977. No free database knows them, so scanning one opens the form with the
category **Magazine**: type the title (and issue) and save.

### Wishlist: things you want but haven't bought

In a shop, switch on **Add to my wishlist** on the Add page and scan or search. Those go to your **Wishlist** instead
of your collection. When you buy one, open it and tap **Bought it**. Scanning it again also offers **Bought it**.

## 4. Your library

- **Library** has two tabs at the top: **Collection** (what you own) and **Wishlist**.
- **Search** by title, author, ISBN, tag or location.
- The **filter button** (three lines getting shorter) opens a panel with **location** (with country flags; "No location set" finds things you still need to
  sort), **category**, **tag** and **reading status**. Filters you set show as chips under the search box; tap a chip's ✕ to remove it.
- The **↑↓ button** sorts: title, author, year or recently added.
- The button next to it switches between **covers** and a **list**.
- Books you are reading, have read or didn't finish show a small chip with their status.
- **Location** can be a country (picked from the list; its flag shows, e.g. 🇹🇷 Turkey) or anything else ("Living room").
- **Changing many at once:**
  1. Tap **Select**, then tap items, or use **Select all shown** after filtering.
  2. Then set the location, category or reading status, add or remove a tag, move them to the wishlist, or delete
     them.

### A book's page

Tap anything in your library to open it.

- **Edit** changes the details, including an optional **English title** for books in another language (it shows under
  the title and can be searched), and the **reading status**: Read, Currently reading, Not read or Did not finish.
  Books you've read can get the **date read**. CDs, records and wishlist items have no reading status.
- **Lending:** tap **Lend it** and type who has it. When it comes back, tap **It's back**.
- **Copies:** use − and + next to Copies.
- **Look up again** fills in details that are still missing.
- **Series:** for manga and other series, the page shows every volume: the ones you have, the ones on your wishlist,
  and the missing ones (greyed out, with the release date for upcoming volumes). Tap **+ Wishlist** under a missing
  volume, or **Add all missing to wishlist**. A chip says whether the series is finished.
- **Delete** asks you to tap twice, so you can't delete something by accident.

Volumes are written as "Title, Vol. 2", so a series sorts together.

### Stats

**Stats** shows how many books, CDs and so on you own, how many copies and how many are lent out, how many you added
each month, how many books you've read, and your collection by language, location, category and reading status.
Wishlist items don't count.

## 5. Friends

The **Friends** tab lets you look at each other's libraries. It's optional, and off until you turn it on.

**To add a friend's library:** open the link they sent you, or paste their link or code under
**Add a friend's library**. Their libraries are listed at the top of the Friends tab; tap one to look through it.

**To share yours:**
1. Type the name friends should see.
2. Tap **Start sharing**.
3. Send the link (**Copy link** or **Share…**). When friends open it, your library appears in their Friends tab.

What sharing means:
- Anyone with the link can **look** at everything in your sheet, including notes and who you lent things to. They can't
  change anything.
- Tap **Stop sharing** at any time; the link stops working right away.

## 6. Importing an existing list

**More → Import from a CSV file.** From Google Sheets: **File → Download → Comma-separated values (.csv)**.

- Columns are matched by name (title, author, ISBN, location, category…). A file with just ISBNs works too.
- Rows without an ISBN can be matched by **title and author** to find covers and details. Only clear matches are used.

## 7. Where your data lives

Everything is stored in your spreadsheet in Google Drive. It belongs to you.

- Open it from the app: **More → Open in Google Sheets**, or find it in Google Drive.
- You can edit it directly in Google Sheets, for example to fix a title. Tap **More → Reload from my sheet** (or reopen
  the app) to see the change.
- Please don't delete the `id` column or the hidden `_meta` tab. Renaming or moving columns is fine.
- Deleting the spreadsheet deletes your list, so don't do that unless you mean it.

**Download as Excel:** **More → Download as Excel (.xlsx)**. Or, in Google Sheets: **File → Download → Microsoft Excel
(.xlsx)**.

## 8. Using another phone or computer

Open the app, sign in with the **same Google account**, and your whole library is there. The app finds your existing
spreadsheet; it won't make a second one.

## Questions

| Problem | What to do |
|---|---|
| The camera doesn't start | Allow camera access: iPhone **Settings → Safari → Camera → Allow**, or the camera icon in your browser's address bar. |
| The barcode isn't read | Use more light, hold it 10–20 cm away and keep it still. You can always type the number. |
| The Google window doesn't open or closes immediately | **More → Use full-page sign-in**, then try again. |
| "X changes not saved yet" | You're offline or need to reconnect. The changes are kept on your phone and saved automatically later. |
| A search takes a while | The dots after "Searching" keep moving while it's working. The book databases are sometimes slow. |
