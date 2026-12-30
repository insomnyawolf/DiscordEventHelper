import Component from "../component.js";
import { recomputeRelativeTimestamps, nextSlotId } from "../../js/timestamps.js";
import { nowUtc, utcToInput, inputToUtc } from "../../js/timezone.js";
import { uniqueName, arrangeChildren } from "../../js/util.js";
import { SETTINGS, isOn } from "../../js/settings.js";
import { sameJSON } from "../../js/storage.js";
import { HOUR_MINUTES, MINUTE_MS, DAY_MS } from "../../js/time-units.js";

/** @typedef {import("../timestamp-manager-item/main.js").default} Slot */

/** How long a slot takes to slide to its new place. */
const SLIDE_MS = 300;
/** How long after the last slot a new one starts, in minutes. */
const NEW_SLOT_OFFSET = HOUR_MINUTES;

// Calendar dates are "YYYY-MM-DD" strings, worked out in UTC so no time zone or daylight saving gets in the way.
const DATE_LENGTH = 'YYYY-MM-DD'.length;

/**
 * @param {string} date "YYYY-MM-DD"
 * @returns {number} its start, in milliseconds since the epoch
 */
function dateToMs(date) {
    return Date.parse(`${date}T00:00Z`);
}

/**
 * @param {string} date "YYYY-MM-DD"
 * @param {number} days may be negative
 * @returns {string} "YYYY-MM-DD"
 */
function addDays(date, days) {
    const moved = new Date(dateToMs(date) + days * DAY_MS);
    return moved.toISOString().slice(0, DATE_LENGTH);
}

/**
 * @param {string} from "YYYY-MM-DD"
 * @param {string} to "YYYY-MM-DD"
 * @returns {number} whole days from `from` to `to`
 */
function daysBetween(from, to) {
    return Math.round((dateToMs(to) - dateToMs(from)) / DAY_MS);
}

/**
 * The calendar date of an instant, in the zone dates are typed in.
 * @param {string} utc ISO UTC string
 * @returns {string} "YYYY-MM-DD"
 */
function dateOf(utc) {
    return utcToInput(utc).slice(0, DATE_LENGTH);
}

/**
 * Makes a slot slide to where it is now.
 * @param {Slot} slot
 * @param {number} distance how far above or below it was, in pixels
 * @param {boolean} isOnTop whether it goes over the slots it passes
 */
function slideFrom(slot, distance, isOnTop) {
    const zIndex = isOnTop ? 1 : 0;
    const start = { transform: `translateY(${distance}px)`, zIndex };
    const end = { transform: 'none', zIndex };
    slot.animate([start, end], { duration: SLIDE_MS, easing: 'ease-out' });
}

export default class TimestampManager extends Component {
    /**
     * The last slot edited since they were sorted, to show where it goes when they are.
     * @type {Slot | undefined}
     */
    #edited = undefined;

    /**
     * The slots, in list order: earliest first, once they are sorted (the list itself is the only record of them).
     * @returns {Slot[]}
     */
    get Slots() {
        return /** @type {Slot[]} */ ([...this.DataRef.TimestampList.children]);
    }

    ComponentReady() {
        document.addEventListener('timezone-change', () => this.RefreshZone());
        // Times pass while the page is open: check once a minute which are behind us.
        setInterval(() => this.#refresh(), MINUTE_MS);

        const refs = this.DataRef;
        refs.addTimestampBtn.addEventListener('click', () => this.AddSlot());
        refs.styleSelect.addEventListener('change', () => this.Emit('slots-change'));
        // Clicks around the controls shouldn't open/close the section (on the buttons themselves they don't).
        refs.DefaultStylePicker.addEventListener('click', (event) => {
            if (!event.target.closest('button')) event.preventDefault();
        });
        this.#setupList();
        this.#setupSorting();
        this.#setupTimeline();
        this.#setupMoveMenu();
    }

    /** What the slots ask of the list they are in. */
    #setupList() {
        const list = this.DataRef.TimestampList;
        list.addEventListener('slot-edit', (event) => {
            this.#edited = event.target;
            this.RecomputeAll();
        });
        // Slots that count from it show its new name; the others refill their list when it next gets focus.
        list.addEventListener('slot-label-change', (event) => {
            for (const slot of this.Slots) {
                if (slot.ReferenceSlot === event.target) slot.FillReferenceOptions();
            }
        });
        list.addEventListener('slot-duplicate', event => this.DuplicateSlot(event.target));
        list.addEventListener('slot-remove', event => this.RemoveSlot(event.target));
    }

    /**
     * Nothing changes place while slots are being edited: they are sorted once something outside the list is
     * clicked or focused. Before that click is handled, so "Add slot" counts from the latest one.
     */
    #setupSorting() {
        const list = this.DataRef.TimestampList;
        const sortOutside = (event) => {
            if (!list.contains(event.target)) this.#sortInSight();
        };
        document.addEventListener('click', sortOutside, { capture: true });
        document.addEventListener('focusin', sortOutside);
        document.addEventListener('settings-change', () => this.#sortInSight());
    }

    #setupTimeline() {
        const { timeline } = this.DataRef;
        timeline.addEventListener('timeline-move', (event) => {
            const { id, minutes } = event.detail;
            this.#edited = this.#slotById(id);
            this.#edited.MoveTo(minutes);
            this.RecomputeAll();
        });
        timeline.addEventListener('timeline-pick', event => this.#slotById(event.detail.id).Reveal());
    }

    #setupMoveMenu() {
        const { moveBtn, moveMenu, firstDate, todayBtn, moveDays } = this.DataRef;
        moveBtn.popoverTargetElement = moveMenu;
        firstDate.addEventListener('change', () => {
            // A date still being typed is not valid yet (the year goes 0002, 0020...): it moves nothing.
            if (firstDate.value && firstDate.validity.valid) this.MoveFirstTo(firstDate.value);
        });
        todayBtn.addEventListener('click', () => this.MoveFirstTo(dateOf(nowUtc())));
        moveDays.addEventListener('click', (event) => {
            const button = event.target.closest('button');
            if (button) this.MoveAll(Number(button.dataset.days));
        });
    }

    /** This panel's part of the editor state. */
    get state() {
        return { globalFormat: this.DataRef.styleSelect.value, slots: this.getSlots() };
    }

    /**
     * Loads a preset's default style and (a copy of) its slots. It is silent: no `slots-change` fires, so the caller
     * syncs afterwards.
     */
    applyData({ globalFormat, slots: slotsData }) {
        this.DataRef.styleSelect.value = globalFormat;
        // Slots already on the page are reused, so going back a step keeps the focus and the scroll.
        const old = new Map(this.Slots.map(slot => [slot.SlotID, slot]));
        const slots = new Map(slotsData.map(({ id }) => [id, old.get(id) ?? this.#newSlot(id)]));
        for (const [id, slot] of old) {
            if (!slots.has(id)) slot.remove();
        }
        slotsData.forEach((data, index) => {
            // A first slot without a date (the examples') is for now.
            const defaultUtc = index === 0 ? nowUtc() : '';
            this.#fill(slots.get(data.id), { ...data, utc: data.utc || defaultUtc });
        });
        // Now that every slot exists: a slot can be relative to one further down the list.
        for (const { id, refId } of slotsData) {
            slots.get(id).ReferenceSlot = slots.get(refId);
        }
        arrangeChildren(this.DataRef.TimestampList, [...slots.values()]);
        this.#sort();
        this.RefreshZone();
    }

    /**
     * Puts back an earlier `state` and shows the slot that is different, when it is only one, or one that was not
     * there. Silent, like applyData.
     * @param {TimestampManager['state']} state
     */
    restore({ globalFormat, slots }) {
        const state = { globalFormat, slots };
        if (sameJSON(state, this.state)) return;
        // A relative slot's time follows from another's.
        const contentOf = (slot) => {
            const utc = slot.Mode === 'fixed' ? slot.Utc : '';
            return JSON.stringify({ ...slot.toSlotData(), utc });
        };
        const before = new Map(this.Slots.map(slot => [slot.SlotID, contentOf(slot)]));
        this.applyData(state);
        const changed = this.Slots.filter(slot => contentOf(slot) !== before.get(slot.SlotID));
        const added = changed.find(slot => !before.has(slot.SlotID));
        const onlyChange = changed.length === 1 ? changed[0] : undefined;
        (added ?? onlyChange)?.Reveal();
    }

    /** @returns {Slot} */
    #slotById(id) {
        return this.Slots.find(slot => slot.SlotID === id);
    }

    #nextSlotId() {
        const slots = this.Slots;
        return nextSlotId(new Set(slots.map(slot => slot.SlotID)), slots.length + 1);
    }

    /** Adds a slot that counts from the last one, and lands on its label for naming it. */
    AddSlot() {
        const last = this.Slots.at(-1);
        const id = this.#nextSlotId();
        const slot = this.#newSlot(id);
        this.#fill(slot, {
            label: `Slot ${id.toUpperCase()}`,
            style: '',
            utc: last ? '' : nowUtc(),
            offsetMinutes: last ? NEW_SLOT_OFFSET : 0,
        });
        slot.ReferenceSlot = last;
        this.#landOn(slot);
    }

    /** Puts a new slot in its place, in view and with the cursor in its label. */
    #landOn(slot) {
        this.#sort();
        this.RecomputeAll();
        slot.scrollIntoView({ block: 'nearest' });
        slot.EditLabel();
    }

    /**
     * An empty slot at the end of the list; no recompute, no event.
     * @returns {Slot}
     */
    #newSlot(id) {
        const slot = /** @type {Slot} */ (document.createElement('timestamp-manager-item'));
        slot.SlotID = id;
        this.DataRef.TimestampList.append(slot);
        return slot;
    }

    /** Everything a slot holds but the one it counts from. */
    #fill(slot, { label, style, utc, offsetMinutes }) {
        slot.Label = label;
        slot.Style = style;
        slot.Utc = utc;
        slot.OffsetMinutes = offsetMinutes;
    }

    /**
     * Copies a slot (right below itself, as both have the same time), with a label that doesn't clash, and lands on its
     * label for renaming.
     */
    DuplicateSlot(source) {
        const takenLabels = new Set(this.Slots.map(slot => slot.Label.trim()));
        const withoutNumber = source.Label.trim().replace(/\s*\(\d+\)$/, '');
        const label = uniqueName(withoutNumber || 'Slot', name => takenLabels.has(name));
        const copy = this.#newSlot(this.#nextSlotId());
        this.#fill(copy, { ...source.toSlotData(), label });
        source.after(copy);
        copy.ReferenceSlot = source.ReferenceSlot;
        this.#landOn(copy);
    }

    /** Slots with a date of their own (fixed and set); relative ones follow them. */
    get #datedSlots() {
        return this.Slots.filter(slot => slot.Mode === 'fixed' && slot.Utc);
    }

    /**
     * Moves every dated slot by whole days, keeping its clock time in the zone dates are typed in
     * (so a daylight saving change in between doesn't move an event by an hour).
     * @param {number} days may be negative
     */
    MoveAll(days) {
        for (const slot of this.#datedSlots) {
            const [date, time] = utcToInput(slot.Utc).split('T');
            slot.Utc = inputToUtc(`${addDays(date, days)}T${time}`);
        }
        this.RecomputeAll();
    }

    /** The date of the earliest dated slot, "YYYY-MM-DD" (empty when there is none). */
    get #firstDate() {
        const dates = this.#datedSlots.map(slot => dateOf(slot.Utc));
        return dates.sort()[0] ?? '';
    }

    /**
     * Moves every dated slot by the same number of days so the earliest lands on `date`; the gaps between them stay.
     * @param {string} date "YYYY-MM-DD"
     */
    MoveFirstTo(date) {
        const days = daysBetween(this.#firstDate, date);
        if (days) this.MoveAll(days);
    }

    /** @param {Slot} slot */
    RemoveSlot(slot) {
        slot.remove();
        // Slots that counted from it keep their time, as fixed ones; the others refill their list when it next gets focus.
        for (const other of this.Slots) {
            if (other.ReferenceSlot === slot) other.MakeFixed();
        }
        this.#sort(); // those may be groups of their own now
        this.RecomputeAll();
    }

    /**
     * Puts the slots in order of time. The ones at the same time stay as they were, and the ones without a time go last.
     * Grouped, that is the order inside each group, and the groups go by their earliest slot.
     * @returns {boolean} whether any changed place
     */
    #sort() {
        const slots = this.Slots;
        const timeOf = ({ utc }) => Date.parse(utc) || Infinity;
        const times = new Map(this.getSlots().map((data, index) => [slots[index], timeOf(data)]));
        const sorted = slots.toSorted((a, b) => times.get(a) - times.get(b) || 0); // Infinity - Infinity is NaN
        for (const slot of slots) delete slot.dataset.group;
        const arranged = isOn(SETTINGS.slotGroups) ? this.#group(sorted) : sorted;
        return arrangeChildren(this.DataRef.TimestampList, arranged);
    }

    /**
     * Brings the slots that count from the same fixed one together, and writes over each group which one that is.
     * @param {Slot[]} sorted
     * @returns {Slot[]}
     */
    #group(sorted) {
        const groups = Map.groupBy(sorted, slot => slot.Origin);
        // One group alone has nothing to be told apart from.
        if (groups.size > 1) {
            for (const [origin, [first]] of groups) {
                first.dataset.group = origin ? origin.Label || origin.SlotID : 'No fixed date';
            }
        }
        return [...groups.values()].flat();
    }

    /** Sorts the slots by sliding them to their new places, and lights up the one just edited if it got another. */
    #sortInSight() {
        const edited = this.#edited;
        this.#edited = undefined;
        const before = this.Slots;
        const oldTops = before.map(slot => slot.getBoundingClientRect().top);
        if (!this.#sort()) return;
        this.RecomputeAll();

        const hasEditedMoved = edited && before.indexOf(edited) !== this.Slots.indexOf(edited);
        if (hasEditedMoved) edited.LightUp();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        before.forEach((slot, index) => {
            const distance = oldTops[index] - slot.getBoundingClientRect().top;
            if (distance) slideFrom(slot, distance, slot === edited);
        });
    }

    /** The slots' data, relative times resolved (a fresh copy on every call). */
    getSlots() {
        const slots = this.Slots.map(slot => slot.toSlotData());
        recomputeRelativeTimestamps(slots);
        return slots;
    }

    /**
     * Every date field shows its instant again: the zone dates are typed in changed, or the slots were just loaded.
     * Nothing is saved.
     */
    RefreshZone() {
        this.Slots.forEach(slot => slot.RefreshZone());
        this.#refresh();
    }

    /** After any slot change: refresh what the slots show, then announce it. */
    RecomputeAll() {
        this.#refresh();
        this.Emit('slots-change');
    }

    // Each slot shows its resolved time and whether another slot has the same label; the panel counts the times
    // already past, "Move all" shows the earliest date, and the timeline draws them.
    #refresh() {
        const { firstDate, timeline, pastNote } = this.DataRef;
        firstDate.value = this.#firstDate;
        const items = this.Slots;
        const slots = this.getSlots();
        const slotsByLabel = Map.groupBy(slots, slot => slot.label.trim());
        slots.forEach(({ label, utc }, index) => {
            const key = label.trim();
            items[index].ComputedTime = utc || '';
            items[index].Duplicate = key !== '' && slotsByLabel.get(key).length > 1;
        });
        timeline.Slots = slots;
        const pastCount = items.filter(item => item.Past).length;
        pastNote.textContent = pastCount ? `${pastCount} in the past` : '';
        pastNote.hidden = !pastCount;
    }
}
