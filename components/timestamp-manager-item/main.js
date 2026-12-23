import Component from "../component.js";
import { confirmAction } from "../../js/confirm.js";
import { LOCAL_ZONE, getZone, isLocalZone, utcToInput, inputToUtc } from "../../js/timezone.js";

const SlotMode = Object.freeze({
    Fixed: 'fixed',
    Relative: 'relative',
});

const WHEN = {
    short: { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
    full: { dateStyle: 'full', timeStyle: 'long' },
};

const formatters = new Map(); // one formatter per style and zone, built on first use

/**
 * A date the way a person reads it, on the clock of `zone` (the one dates are typed in, by default).
 * @param {Date} date
 * @param {keyof typeof WHEN} style 'short' | 'full'
 * @param {string} [zone] an IANA time zone
 * @returns {string}
 */
function formatWhen(date, style, zone = getZone()) {
    const key = `${style}|${zone}`;
    if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat([], { ...WHEN[style], timeZone: zone }));
    return formatters.get(key).format(date);
}

export default class TimestampEntry extends Component {
    /** @type {string} stable internal key (used by "relative to" links); the label is the template tag */
    SlotID = '';
    /** @type {string} the label as last announced, so a rename can tell the old tag from the new */
    #tag = '';
    /** @type {TimestampEntry | undefined} the slot a relative one counts from */
    ReferenceSlot = undefined;

    get Mode() { return this.DataRef.Mode.value; }
    set Mode(value) {
        const dr = this.DataRef;
        const next = value === SlotMode.Relative ? SlotMode.Relative : SlotMode.Fixed;
        dr.Mode.value = next;
        this.dataset.mode = next;
        dr.FixedGroup.hidden = next !== SlotMode.Fixed;
        dr.RelativeGroup.hidden = next !== SlotMode.Relative;
    }

    get Label() { return this.DataRef.label.value; }
    set Label(val) {
        this.DataRef.label.value = val ?? '';
        this.#tag = this.Label.trim();
    }

    /** Puts the cursor in the label, ready to be typed over. */
    EditLabel() {
        this.DataRef.label.focus();
        this.DataRef.label.select();
    }

    /** @type {string} the fixed instant as an ISO UTC string ('' = not set); the date field only shows it */
    #utc = '';

    /** The instant of a fixed slot, as an ISO UTC string (empty when not set). */
    get Utc() { return this.#utc; }
    set Utc(val) {
        this.#utc = val || '';
        this.RefreshZone();
    }

    /** Redisplays the instant on the clock of the zone dates are typed in. */
    RefreshZone() {
        this.DataRef.DateTimeInput.value = utcToInput(this.#utc);
    }

    /** 60 minutes become 1 hour, 24 hours 1 day (and back down when stepping below 0); days stop at 999. */
    #carryOffset() {
        const [d, h, m] = this.#offsetParts();
        if ([d, h, m].every(n => Number.isNaN(n) || n >= 0) && !(h >= 24) && !(m >= 60) && !(d > 999)) return; // nothing to carry (also while a field is being retyped)
        this.#writeOffset(Math.min(Math.max(((d || 0) * 24 + (h || 0)) * 60 + (m || 0), 0), 999 * 1440 + 1439));
    }

    /** Splits a non-negative number of minutes into the days / hours / minutes fields. */
    #writeOffset(total) {
        const dr = this.DataRef;
        dr.OffsetDays.value = String(Math.floor(total / 1440));
        dr.OffsetHours.value = String(Math.floor(total % 1440 / 60));
        dr.OffsetMinutes.value = String(total % 60);
    }

    /** The days / hours / minutes fields as numbers (NaN while one is empty or being retyped). */
    #offsetParts() {
        const { OffsetDays, OffsetHours, OffsetMinutes } = this.DataRef;
        return [OffsetDays, OffsetHours, OffsetMinutes].map(el => parseInt(el.value, 10));
    }

    get OffsetMinutes() {
        const sign = Number(this.DataRef.OffsetSignSelect.value) < 0 ? -1 : 1;
        const [days, hrs, mins] = this.#offsetParts().map(n => n || 0);
        return sign * ((days * 24 + hrs) * 60 + mins);
    }
    set OffsetMinutes(total) {
        const dr = this.DataRef;
        const num = Number(total) || 0;
        dr.OffsetSignSelect.value = num < 0 ? '-1' : '+1';
        this.#writeOffset(Math.abs(num));
    }

    get Style() { return this.DataRef.style.value; }
    set Style(val) {
        this.DataRef.style.value = val ?? '';
    }

    /**
     * Shows the slot's resolved time (an ISO UTC string): next to a relative slot's label, and under a
     * fixed slot's date field when dates are typed in a zone other than the browser's own.
     */
    set ComputedTime(val) {
        const date = val ? new Date(val) : null;
        const valid = Boolean(date) && !isNaN(date);
        const { Computed, LocalHint } = this.DataRef;
        const relative = this.Mode === SlotMode.Relative;

        const show = relative && valid;
        Computed.hidden = !show;
        Computed.textContent = show ? `-> ${formatWhen(date, 'short')}` : '';
        Computed.title = show ? `Resolves to ${formatWhen(date, 'full')}` : '';

        const echo = !relative && valid && !isLocalZone();
        LocalHint.hidden = !echo;
        LocalHint.textContent = echo ? `= ${formatWhen(date, 'short', LOCAL_ZONE)} your time` : '';
    }

    /** Flags a label shared with another slot: only the first one would resolve in the template. */
    set Duplicate(isDuplicate) {
        const input = this.DataRef.label;
        input.classList.toggle('is-duplicate', isDuplicate);
        input.title = isDuplicate
            ? 'Another timestamp has this label; only the first one is used by {tags}'
            : 'Label (also the {tag} name used in the template)';
    }

    ComponentReady() {
        const dr = this.DataRef;

        dr.InsertTag.addEventListener('click', () => this.Emit('insert-tag', { tag: this.#tag }));
        // The list itself belongs to <timestamp-manager>, which answers these.
        dr.MoveUp.addEventListener('click', () => this.Emit('slot-move', { delta: -1 }));
        dr.MoveDown.addEventListener('click', () => this.Emit('slot-move', { delta: 1 }));
        dr.DuplicateSlot.addEventListener('click', () => this.Emit('slot-duplicate'));
        dr.RemoveSlot.addEventListener('click', async () => {
            if (await confirmAction('Remove Timestamp', `Remove timestamp "${this.#tag}"? Any {${this.#tag}} tags using it will stop resolving.`)) this.Emit('slot-remove');
        });
        dr.Mode.addEventListener('change', () => {
            this.Mode = dr.Mode.value;
            this.FillReferenceOptions();
            this.#edited();
        });

        // The label is the tag used in the template; renaming it rewrites the template's tags.
        // An empty label keeps the previous tag until a new one is typed.
        dr.label.addEventListener('input', () => {
            const next = this.Label.trim();
            if (next && next !== this.#tag) {
                this.Emit('slot-label-change', { oldLabel: this.#tag, newLabel: next });
                this.#tag = next;
            }
            this.#edited();
        });

        dr.DateTimeInput.addEventListener('input', () => {
            this.#utc = inputToUtc(dr.DateTimeInput.value);
            this.#edited();
        });
        dr.style.addEventListener('change', () => this.#edited());
        dr.OffsetSignSelect.addEventListener('change', () => this.#edited());
        // The fields run one step past their range (min -1, max 24 / 60) so the spinner can carry over.
        for (const input of [dr.OffsetDays, dr.OffsetHours, dr.OffsetMinutes]) {
            input.addEventListener('input', () => {
                this.#carryOffset();
                this.#edited();
            });
        }

        dr.Reference.addEventListener('focus', () => this.FillReferenceOptions());
        dr.Reference.addEventListener('change', () => {
            const selectedOpt = dr.Reference.selectedOptions[0];
            this.ReferenceSlot = selectedOpt ? selectedOpt.refValue : undefined;
            this.#edited();
        });
    }

    /** Offers every other slot in the list as the one this slot is relative to. */
    FillReferenceOptions() {
        const refSelect = this.DataRef.Reference;
        const currentId = this.ReferenceSlot?.SlotID || refSelect.value;
        const refs = [...(this.parentElement?.children ?? [])].filter(i => i !== this);

        const options = refs.map(ref => {
            const opt = new Option(ref.Label || ref.SlotID, ref.SlotID);
            opt.refValue = ref;
            return opt;
        });

        refSelect.replaceChildren(...options);
        this.ReferenceSlot = refs.find(r => r.SlotID === currentId) ?? refs[0];
        refSelect.value = this.ReferenceSlot?.SlotID ?? '';
    }

    toSlotData() {
        return {
            id: this.SlotID,
            label: this.Label,
            mode: this.Mode,
            style: this.Style,
            utc: this.Utc,
            refId: this.ReferenceSlot ? this.ReferenceSlot.SlotID : '',
            offsetMinutes: this.OffsetMinutes,
        };
    }

    #edited() {
        this.Emit('slot-edit');
    }
}
