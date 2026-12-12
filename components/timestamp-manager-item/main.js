import Component from "../component.js";

export const SlotMode = Object.freeze({
    Fixed: 'fixed',
    Relative: 'relative',
});

export default class TimestampEntry extends Component {
    SlotID = '';
    #Mode = SlotMode.Fixed;
    #label = '';
    #datetimeLocal = '';
    #offsetMinutes = 0;
    #style = '';
    ReferenceSlot = undefined;
    Manager = undefined;

    get Mode() { return this.#Mode; }
    set Mode(value) {
        const next = value === SlotMode.Relative ? SlotMode.Relative : SlotMode.Fixed;
        this.#Mode = next;
        if (this.DataRef?.Mode) {
            this.DataRef.Mode.value = next;
        }
        this.SetUiMode(next === SlotMode.Fixed, next === SlotMode.Relative);
    }

    get Label() { return this.DataRef?.label ? this.DataRef.label.value : this.#label; }
    set Label(val) {
        this.#label = val ?? '';
        if (this.DataRef?.label) this.DataRef.label.value = this.#label;
        if (this.DataRef?.title) this.DataRef.title.textContent = `{${this.SlotID}} — ${this.#label || 'Untitled'}`;
    }

    get DatetimeLocal() { return this.DataRef?.datetime ? this.DataRef.datetime.value : this.#datetimeLocal; }
    set DatetimeLocal(val) {
        this.#datetimeLocal = val ?? '';
        if (this.DataRef?.datetime) this.DataRef.datetime.value = this.#datetimeLocal;
    }

    get OffsetMinutes() {
        if (!this.DataRef?.hours) return this.#offsetMinutes;
        const sign = this.DataRef?.sign?.value === '-' ? -1 : 1;
        const hrs = parseInt(this.DataRef?.hours?.value || '0', 10) || 0;
        const mins = parseInt(this.DataRef?.minutes?.value || '0', 10) || 0;
        return sign * (hrs * 60 + mins);
    }
    set OffsetMinutes(total) {
        const num = Number(total) || 0;
        this.#offsetMinutes = num;
        const sign = num < 0 ? '-' : '+';
        const abs = Math.abs(num);
        const hrs = Math.floor(abs / 60);
        const mins = abs % 60;
        if (this.DataRef?.sign) this.DataRef.sign.value = sign;
        if (this.DataRef?.hours) this.DataRef.hours.value = String(hrs);
        if (this.DataRef?.minutes) this.DataRef.minutes.value = String(mins);
    }

    get Style() { return this.DataRef?.style ? this.DataRef.style.value : this.#style; }
    set Style(val) {
        this.#style = val ?? '';
        if (this.DataRef?.style) this.DataRef.style.value = this.#style;
    }

    set ComputedDatetimeLocal(val) {
        if (this.DataRef?.computed) this.DataRef.computed.value = val ?? '';
    }

    ComponentReady() {
        const dr = this.DataRef;
        this.RelativeGroup = dr.RelativeGroup;
        this.FixedGroup = dr.FixedGroup;
        this.ReferenceSelect = dr.reference;

        if (dr.title) dr.title.textContent = `{${this.SlotID}} — ${this.#label || 'Untitled'}`;
        if (dr.label) dr.label.value = this.#label;
        if (dr.datetime) dr.datetime.value = this.#datetimeLocal;
        if (dr.style) dr.style.value = this.#style;
        this.OffsetMinutes = this.#offsetMinutes;
        this.Mode = this.#Mode;

        dr.moveUpBtn?.addEventListener('click', () => this.Manager?.MoveSlot(this, -1));
        dr.moveDownBtn?.addEventListener('click', () => this.Manager?.MoveSlot(this, 1));
        dr.removeBtn.addEventListener('click', () => this.Remove());
        dr.Mode.addEventListener('change', () => {
            this.Mode = dr.Mode.value;
            this.FillReferenceOptions();
            this.#notifyManager();
        });

        dr.label.addEventListener('input', () => {
            if (dr.title) dr.title.textContent = `{${this.SlotID}} — ${dr.label.value || 'Untitled'}`;
            this.#notifyManager();
        });

        dr.datetime.addEventListener('input', () => this.#notifyManager());
        dr.style?.addEventListener('change', () => this.#notifyManager());
        dr.sign.addEventListener('change', () => this.#notifyManager());
        dr.hours.addEventListener('input', () => this.#notifyManager());
        dr.minutes.addEventListener('input', () => this.#notifyManager());

        this.ReferenceSelect.addEventListener('focus', () => this.FillReferenceOptions());
        this.ReferenceSelect.addEventListener('change', () => {
            const selectedOpt = this.ReferenceSelect.selectedOptions[0];
            this.ReferenceSlot = selectedOpt ? selectedOpt.refValue : undefined;
            this.#notifyManager();
        });
    }

    Remove() {
        this.Manager?.RemoveSlot(this);
        this.remove();
    }

    SetUiMode(fixedVisible, relativeVisible) {
        this.FixedGroup.hidden = fixedVisible;
        this.RelativeGroup.hidden = relativeVisible;
    }

    GetValidReferenceSlots() {
        return (this.Manager?.Slots || []).filter(i => i !== this);
    }

    FillReferenceOptions() {
        const refSelect = this.ReferenceSelect;
        if (!refSelect) return;
        const currentId = this.ReferenceSlot?.SlotID || refSelect.value;
        const refs = this.GetValidReferenceSlots();

        const options = refs.map(ref => {
            const opt = new Option(`${ref.Label || ref.SlotID} ({${ref.SlotID}})`, ref.SlotID);
            opt.refValue = ref;
            return opt;
        });

        refSelect.replaceChildren(...options);
        if (currentId && refs.some(r => r.SlotID === currentId)) {
            refSelect.value = currentId;
            this.ReferenceSlot = refs.find(r => r.SlotID === currentId);
        } else if (refs.length > 0) {
            refSelect.selectedIndex = 0;
            this.ReferenceSlot = refs[0];
        } else {
            this.ReferenceSlot = undefined;
        }
    }

    toSlotData() {
        return {
            id: this.SlotID,
            label: this.Label,
            mode: this.Mode,
            style: this.Style,
            datetimeLocal: this.DatetimeLocal,
            refId: this.ReferenceSlot ? this.ReferenceSlot.SlotID : '',
            offsetMinutes: this.OffsetMinutes,
        };
    }

    #notifyManager() {
        this.Manager?.RecomputeAll();
    }
}
