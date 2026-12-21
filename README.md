# DiscordEventHelper

Tried to do a silly tool as an internal utility


Ai did something that worked

I wasn't happy with it so i am rewriting it on my own way

And somehow i kinda remade angular from scratch ;-;

Components everywhere \:D/ (internally i'm in pain, i may add a optional build step to pack and minify everything for "production ready" use at some point but the code will always work without it)

I still do need to clean up and fix a lot of bs....

Regex for parsing discord's md will be the bane of my existance at this point i may end writing my own markdown compiler...
↑
Well this change helps a bit but still i wonder if a full compiler with a tokenizer and AST would be better......

## What it does

Write your Discord event message once, add timestamp slots, and post it to your webhooks.

* Slots become Discord timestamps, so everyone sees their own time
* Pick the time zone you type dates in (everything is saved as UTC)
* Live preview, embeds and post-as name/avatar per webhook
* Image links are previewed when they end in png, apng, jpg, jpeg, gif, webp, avif or bmp (whatever comes after a `?` or a `#` is ignored)
* Share with edit links or back up your presets
* No backend, no tracking, everything stays in your browser

Webhook URLs are secrets, don't share them (or their setup links) with people you don't trust.

Just vanilla JS, no build step: serve the folder with any static server.

## Bugs

* [x] Overriden date formats are not saved on export/load
* [x] Embed images seems to not be exported either (only on files)

## ToDo

* [x] Accesibility improvements
* [ ] Cleanups (i'll probably never think it's clean enough i guess)
* [ ] Move the nav bar to it's own component
    * [ ] Rework how the backup and restore is made after this change
* [x] Merge Export / Easy Edit logic as much as possible
* [x] Rework Interface to better use the space
* [x] Move al logic that is part of a component into that component
* [x] Add a button to only send the edit link
* [x] Add a button to just copy the edit link
* [x] Better example templates
* [x] Allow deleting the built in templates
* [x] Timezones ;-;
* [ ] More embed parts: footer, author, thumbnail and fields
* [x] Allow a message and an embed at the same time, so mentions can ping from the message while the embed holds the details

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

## Other

Any suggestions and complains will be considered so feel free to open PR or issues with them

Responsive design is the basne of my existance, sorry for the spaguetti