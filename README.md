# DiscordEventHelper

A small web page to write Discord event announcements with timestamps that show in everyone's own time zone, preview them the way Discord will, and post them through webhooks. It runs fully in your browser.

[Open the tool](https://insomnyawolf.github.io/DiscordEventHelper/)

## What it does

Write your Discord event message once, add timestamp slots, and post it to your webhooks.

### Timestamps

* Slots become Discord timestamps (`<t:…>`), so everyone sees the time in their own time zone
* Fixed slots, or slots relative to another one (e.g. "doors open 15 minutes before the start"), so moving one time moves the rest
* Slots sort themselves by time, earliest first, once you finish editing them
* Duplicate and remove slots; two slots with the same label are flagged
* Insert a slot as a `{tag}` with one click; every Discord display style, as a default or per slot or per tag (`{Start:R}`)
* Pick the time zone you type dates in (everything is saved as UTC)
* Move all fixed times at once (so the earliest lands on a date you pick, or by 1, 7 or 30 days), keeping their clock time
* Times that are already in the past are marked on their slot, and counted at the top
* Typed Discord timestamps (`<t:1767225600:F>`) can be converted into slots and `{tags}` with one click
* Experimental (turn it on in Settings): a timeline of the slots, to see them in order, jump to one with a click and, optionally, drag them to move them
* Experimental (turn it on in Settings): with more than one fixed slot, group each one with the slots that count from it

### Writing

* Undo and redo for every edit: the open preset (typing, slots, embeds, files...), creating, renaming, deleting, restoring and switching presets, opening an edit link, and the webhooks. With the buttons in the top bar, or Ctrl+Z and Ctrl+Y; how many steps are kept is in Settings
* Live preview that follows Discord's markdown: headings, small text, lists, quotes, code blocks, spoilers, links, mentions, custom emoji and timestamps, shown with the name and picture the post will have
* Raw Markdown view and Copy Markdown, to paste the message anywhere
* The editor tints known and unknown `{tags}` and every mention, with mentions that ping people in orange, and links inside a `||spoiler||` in yellow
* Warnings under the editor: who the message will ping, and when a spoilered link would hide every embed behind a spoiler too
* Character counters for Discord's limits (the message, each embed and the 6000 shared by all embeds), checked again before sending
* Image links are previewed when they end in png, apng, jpg, jpeg, gif, webp, avif or bmp (whatever comes after a `?` or a `#` is ignored), and blurred when they are inside a `||spoiler||`. Discord doesn't preview them in a message with embeds, so there each one is sent as an embed of its own, above yours, while there is room (10 in total)
* Up to 10 embeds under the message, each with a title (with a link), colour, text and a picture from a link or uploaded from your computer, and a warning when a mention in one won't ping anyone
* Embeds can be reordered, and clicking one in the preview opens it in the editor
* Attach files under the message (pictures show in the preview), each one optionally as a spoiler

### Posting

* Post to several webhooks at once, each with its own name and avatar
* Choose which mentions may ping (@everyone/@here, roles, users); a message that pings asks to "Send and notify" before it goes out
* Silent messages (no push notifications), and an option to hide embeds and link previews
* Each webhook is checked with Discord when added: a deleted or mistyped one is flagged, and its own name and picture fill in the blanks
* Failed webhooks are marked and can be retried on their own
* Share a webhook with another organizer through a private setup link

### Presets and sharing

* Presets saved as you type, in a searchable list with new, duplicate, rename and delete
* Edit links that reopen a template for editing: copy one, or post it to a webhook
* Back up and restore all your presets as a JSON file
* Changes sync between open tabs
* Examples to start from, plus two for testing: "Everything (Test)" uses nearly every feature at once, "Spoilers (Test)" shows how spoilers hide pictures and embeds

### Privacy

* No backend, no tracking, everything stays in your browser
* Works on phones too (more or less); on desktop, switch between three columns and one

Webhook URLs are secrets, don't share them (or their setup links) with people you don't trust. A webhook you remove can be brought back with undo until you close the page.

Just vanilla JS, no build step: serve the folder with any static server.

## Bugs

* [x] Overriden date formats are not saved on export/load
* [x] Embed images seems to not be exported either (only on files)

## ToDo

* [x] Accesibility improvements
* [x] Move the nav bar to it's own component and rework it
    * [x] Rework how the backup and restore is made after this change
    * [x] Label the backup file (app name and version) so a wrong JSON file gets a clear error
* [x] Merge Export / Easy Edit logic as much as possible
* [x] Rework Interface to better use the space
* [x] Move al logic that is part of a component into that component
* [x] Add a button to only send the edit link
* [x] Add a button to just copy the edit link
* [x] Better example templates
* [x] Allow deleting the built in templates
* [x] Timezones ;-;
* [x] Allow a message and an embed at the same time, so mentions can ping from the message while the embed holds the details
* [x] Opcional 1 column layout on desktop
* [x] Spoiler option for uploaded pictures (as files attached to the message: Discord ignores it for embed pictures)
* [x] Undo for what the browser's own Ctrl+Z can't (move all, convert timestamps, removing things), instead of confirm dialogs (maybe?)
* [ ] Maybe extend the backup to include everything (webhooks and settings too), with optional simple password protection
* [ ] Code highlighting for code blocks with a language in the preview
* [ ] Full keyboard support on the app so you don't need to pick the mouse for anything
    * [ ] Arrow keys (and Home/End) to move through the top bar menus
* [x] EXPERIMENTAL: A visual timeline of the slots
    * [x] EXPERIMENTAL: Dragging the slots on the timeline to move them (this will also update the slots depending on them)
* [x] EXPERIMENTAL: Group the slots by the fixed one they count from, to see at a glance which ones move together (only when there is more than one fixed slot)
* [ ] Cleanups (i'll probably never think it's clean enough i guess)

## Ai disclaimer

Ai was used during the development of this project, 
I am trying to heavily guide it and do cleanup after it (that's how i ended making my own micro-web-framework without build step... angular and vue corrupted me....)
Getting this project to a point where i am really happy with it will take time but i'll try for it to at least be functional

## Won't do for now

* [ ] Hide the image link in a plain message, leaving only the picture (Discord keeps it, so this needs a trick) {is tgis even possible}
* [ ] 4:3 screens, just use the single column layout (plz no bully) i am not good with web design and i don't want to just let the AI do things on it's own completely, i had enopugh with adding mobile support
* [ ] Ctrl+Enter to send: it would still need the confirm dialog, so it saves very little
* [ ] Editing an already posted message through the webhook: it would need message ids kept per webhook (lost on reload) and a second code path, so deleting the message in Discord and sending it again is the way for now
* [ ] Duplicate a group of relative timestamps in one go (for example to repeat the same schedule next week), this is usefull but how much compared to what it requieres?
* [ ] More embed parts: footer, author, thumbnail and fields
* [ ] Posting on forum channels (i don't hate myself enough yet)

## Other

Any suggestions and complains will be considered so feel free to open PR or issues with them

Responsive design is the basne of my existance, sorry for the spaguetti

## Lore and rambling

Tried to do a silly tool as an internal utility


Ai did something that worked

I wasn't happy with it so i am rewriting it on my own way

And somehow i kinda remade angular from scratch ;-;

Components everywhere \:D/ (internally i'm in pain, i may add a optional build step to pack and minify everything for "production ready" use at some point but the code will always work without it)

I still do need to clean up and fix a lot of bs....

Regex for parsing discord's md will be the bane of my existance at this point i may end writing my own markdown compiler...
↑
Well this change helps a bit but still i wonder if a full compiler with a tokenizer and AST would be better......

I swear i'm going insane