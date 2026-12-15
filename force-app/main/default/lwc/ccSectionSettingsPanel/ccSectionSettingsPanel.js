import { LightningElement, api } from 'lwc';
import { TARGET_TOKENS, TARGET_LABELS, normalizeSpacing, defaultSpacing, sidesFromCss } from 'c/ccTemplateSchema';
import { isolateNativeEvents } from 'c/ccEventGuard';

const LEVEL_LABELS = { container: 'container', row: 'row', column: 'column' };
const BIND_OPTIONS = [
    { label: 'Padding', value: 'padding' },
    { label: 'Margin', value: 'margin' },
    { label: 'Background (color, gradient, image)', value: 'background' },
    { label: 'Hide on desktop / mobile', value: 'hide' },
    { label: 'Column layout', value: 'column-direction' }
];
const GROUP_TARGETS = { padding: ['padding'], margin: ['margin'], background: ['bgColor', 'bgGradient', 'bgImage'] };
const OUTPUT = {
    padding: 'Editors send four values, "Top px Right px Bottom px Left px", for example 10px 20px 10px 20px.',
    margin: 'Editors send four values, "Top px Right px Bottom px Left px", for example 0px 0px 24px 0px.',
    bgColor: 'Editors send one hex color, #XXXXXX. Place it where a color goes, for example background-color or bgcolor.',
    bgGradient: 'Editors send complete declarations: background-color, background-image: linear-gradient(...), background-repeat, background-size and min-height. The placeholder stands for all of them. Color and gradient presets are defined below.',
    bgImage: 'Editors send complete declarations: background-color, background-image: url(...), background-position, background-repeat, background-size, min-height and width. The image can differ for desktop and mobile (mobile inherits desktop) and, optionally, for dark mode, from a URL, an upload or Salesforce CMS. There are no presets.'
};
const GROUP_NOTES = {
    hide: 'Adds the classes cc-hide-dsk and cc-hide-mob to this element. The Master Template shell CSS must define them.',
    'column-direction': 'Column behavior is set on the parent row: reading direction and the cc-stack-mob class. The shell CSS must define cc-stack-mob.'
};

/**
 * Step 2 of a content block or single-block template. Settings are tabs. Each tab starts disabled.
 * Padding and margin share one tab: defaults are edited on the box, and each can be opened to marketers.
 * Emits spacingchange, bindschange { binds }, place, unplace, fallbackchange, sectionchange, nosections, next.
 */
export default class CcSectionSettingsPanel extends LightningElement {
    connectedCallback() {
        isolateNativeEvents(this);
    }

    @api section = null;
    @api info = null;
    @api errors = [];
    @api pendingCount = 0;
    @api canContinue = false;
    @api disabled = false;
    @api noSections = false;
    typed = {};

    get hasSection() {
        return !!this.section;
    }

    get heading() {
        const name = this.section?.label || this.section?.sectionId || '';
        return `2. Settings of the ${LEVEL_LABELS[this.section?.level] || 'section'} ${name}`.trim();
    }

    get isColumnZone() {
        return this.section?.level === 'column' || !!this.section?.asColumn;
    }

    get isRow() {
        return this.section?.level === 'row';
    }

    get zoneName() {
        return this.section?.label || this.section?.sectionId || 'Content zone';
    }

    get settingsDisabled() {
        return this.disabled || this.noSections;
    }

    get settingsBodyClass() {
        return this.noSections ? 'cc-settings__body cc-settings__body_muted' : 'cc-settings__body';
    }

    get showContinue() {
        return this.isColumnZone && (this.noSections || this.canContinue);
    }

    get binds() {
        return this.section?.binds || [];
    }

    get style() {
        return this.info?.styleInfo || { placed: {} };
    }

    get pendingText() {
        if (this.noSections) return 'Layout settings are off for this block.';
        const count = Number(this.pendingCount) || 0;
        return count ? `${count} placeholder${count === 1 ? '' : 's'} still to place in this block.` : 'Every setting has a placeholder.';
    }

    get pendingClass() {
        if (this.noSections) return 'slds-text-body_small slds-m-top_small slds-text-color_weak';
        return `slds-text-body_small slds-m-top_small ${Number(this.pendingCount) > 0 ? 'slds-text-color_error' : 'slds-text-color_success'}`;
    }

    captureText(key) {
        const style = this.style;
        const token = TARGET_TOKENS[key];
        if (key === 'padding' || key === 'margin') {
            const found = style[key];
            return found && !found.includes('{{cc-')
                ? `Found "${key}: ${found}" in the style of this element. It becomes the placeholder and "${found}" the fallback.`
                : `This element has no ${key} in its style. "${key}: ${token}" is added; type the fallback used when nothing is provided.`;
        }
        if (key === 'bgColor') {
            const found = style.backgroundColor || style.bgcolorAttribute;
            return found && !found.includes('{{cc-')
                ? `Found the color "${found}" on this element. It becomes the placeholder and the fallback.`
                : `This element has no background color. "background-color: ${token}" is added; type the fallback.`;
        }
        return style.backgroundDeclarations
            ? `The existing background declarations (${style.backgroundDeclarations}) move into the fallback and ${token} takes their place.`
            : `${token} is added to the style of this element; type the fallback if you want one.`;
    }

    cardFor(key) {
        const target = this.section?.targets?.[key];
        const placed = !!target || !!this.style.placed[key];
        const captured = /^Found|^The existing/.test(this.captureText(key));
        return {
            key,
            title: TARGET_LABELS[key],
            token: TARGET_TOKENS[key],
            output: OUTPUT[key],
            placed,
            notPlaced: !placed,
            capture: this.captureText(key),
            fallback: placed ? target?.fallback || '' : this.typed[key] || '',
            canType: placed || !captured,
            fallbackLabel: 'Fallback (rendered when nothing is provided)'
        };
    }

    get groups() {
        return this.binds
            .filter(bind => GROUP_TARGETS[bind] || GROUP_NOTES[bind])
            .map(bind => {
                const cards = (GROUP_TARGETS[bind] || []).map(key => this.cardFor(key));
                const placedCount = cards.filter(card => card.placed).length;
                return {
                    key: bind,
                    title: BIND_OPTIONS.find(option => option.value === bind).label,
                    note: GROUP_NOTES[bind] || '',
                    hasNote: !!GROUP_NOTES[bind],
                    cards,
                    hasCards: cards.length > 0,
                    needsPlacement: cards.length > 0 && placedCount === 0
                };
            });
    }

    get errorItems() {
        return (this.errors || []).map((message, index) => ({ key: `e${index}`, message }));
    }

    get hasErrors() {
        return (this.errors || []).length > 0;
    }

    get backgroundGroup() {
        return this.groups.find(group => group.key === 'background') || null;
    }

    get spacingEnabled() {
        const defaults = this.section?.defaults || {};
        return !!(defaults.padding || defaults.margin || this.binds.includes('padding') || this.binds.includes('margin'));
    }

    get backgroundEnabled() {
        return this.binds.includes('background');
    }

    get visibilityEnabled() {
        return this.binds.includes('hide');
    }

    get columnsEnabled() {
        return this.binds.includes('column-direction');
    }

    get allowPadding() {
        return this.binds.includes('padding');
    }

    get allowMargin() {
        return this.binds.includes('margin');
    }

    get spacingToggleLabel() {
        return this.spacingEnabled ? 'Disable this setting' : 'Enable this setting';
    }

    get backgroundToggleLabel() {
        return this.backgroundEnabled ? 'Disable this setting' : 'Enable this setting';
    }

    get visibilityToggleLabel() {
        return this.visibilityEnabled ? 'Disable this setting' : 'Enable this setting';
    }

    get columnsToggleLabel() {
        return this.columnsEnabled ? 'Disable this setting' : 'Enable this setting';
    }

    get spacingFieldsDisabled() {
        return this.settingsDisabled || !this.spacingEnabled;
    }

    get spacingBodyClass() {
        return this.spacingFieldsDisabled ? 'cc-settings__tab-body cc-settings__body_muted' : 'cc-settings__tab-body';
    }

    get backgroundBodyClass() {
        return this.settingsDisabled || !this.backgroundEnabled ? 'cc-settings__tab-body cc-settings__body_muted' : 'cc-settings__tab-body';
    }

    get visibilityBodyClass() {
        return this.settingsDisabled || !this.visibilityEnabled ? 'cc-settings__tab-body cc-settings__body_muted' : 'cc-settings__tab-body';
    }

    get columnsBodyClass() {
        return this.settingsDisabled || !this.columnsEnabled ? 'cc-settings__tab-body cc-settings__body_muted' : 'cc-settings__tab-body';
    }

    get paddingTop() { return this.box('padding').top; }
    get paddingRight() { return this.box('padding').right; }
    get paddingBottom() { return this.box('padding').bottom; }
    get paddingLeft() { return this.box('padding').left; }
    get paddingLocked() { return this.box('padding').chained; }
    get paddingLockIcon() { return this.box('padding').lockIcon; }
    get paddingLockTitle() { return this.box('padding').lockTitle; }

    get marginTop() { return this.box('margin').top; }
    get marginRight() { return this.box('margin').right; }
    get marginBottom() { return this.box('margin').bottom; }
    get marginLeft() { return this.box('margin').left; }
    get marginLocked() { return this.box('margin').chained; }
    get marginLockIcon() { return this.box('margin').lockIcon; }
    get marginLockTitle() { return this.box('margin').lockTitle; }

    box(kind) {
        const sides = this.liveSpacing(kind).desktop;
        const chained = !!sides.chained;
        return {
            ...sides,
            chained,
            lockIcon: chained ? 'utility:lock' : 'utility:unlock',
            lockTitle: chained
                ? 'Sides are locked. Unlock to set each side separately.'
                : 'Lock sides. The top value is copied to every side.'
        };
    }

    liveSpacing(kind) {
        const saved = this.section?.defaults?.[kind];
        if (saved) return normalizeSpacing(saved);
        return this.spacingFromStyle(kind) || defaultSpacing(0);
    }

    spacingFromStyle(kind) {
        const raw = this.style[kind];
        const text = raw && !String(raw).includes('{{cc-') ? raw : this.section?.targets?.[kind]?.fallback;
        const sides = sidesFromCss(text);
        return sides ? normalizeSpacing({ desktop: sides, mobile: { inheritFromDesktop: true } }) : null;
    }

    cssOf(spacing) {
        const sides = normalizeSpacing(spacing).desktop;
        return `${sides.top}px ${sides.right}px ${sides.bottom}px ${sides.left}px`;
    }

    emitSpacing({ active, padding, margin, allowPadding, allowMargin }) {
        this.dispatchEvent(new CustomEvent('spacingchange', {
            detail: {
                active,
                padding,
                margin,
                allowPadding,
                allowMargin,
                paddingCss: padding ? this.cssOf(padding) : this.cssOf(this.liveSpacing('padding')),
                marginCss: margin ? this.cssOf(margin) : this.cssOf(this.liveSpacing('margin'))
            }
        }));
    }

    handleSpacingToggle(event) {
        const active = !!event.target.checked;
        if (!active) {
            this.emitSpacing({ active: false, padding: null, margin: null, allowPadding: false, allowMargin: false });
            return;
        }
        this.emitSpacing({
            active: true,
            padding: this.liveSpacing('padding'),
            margin: this.liveSpacing('margin'),
            allowPadding: this.allowPadding,
            allowMargin: this.allowMargin
        });
    }

    handleAllow(event) {
        const kind = event.target.dataset.kind;
        const on = !!event.target.checked;
        this.emitSpacing({
            active: true,
            padding: this.liveSpacing('padding'),
            margin: this.liveSpacing('margin'),
            allowPadding: kind === 'padding' ? on : this.allowPadding,
            allowMargin: kind === 'margin' ? on : this.allowMargin
        });
    }

    handleSide(event) {
        const kind = event.target.dataset.kind;
        const side = event.target.dataset.side;
        const amount = Math.max(0, parseInt(event.target.value, 10) || 0);
        const current = this.box(kind);
        const next = { top: current.top, right: current.right, bottom: current.bottom, left: current.left, chained: current.chained };
        next[side] = amount;
        if (current.chained) {
            next.top = amount;
            next.right = amount;
            next.bottom = amount;
            next.left = amount;
        }
        this.commitBox(kind, next);
    }

    handleLock(event) {
        const kind = event.currentTarget.dataset.kind;
        const current = this.box(kind);
        const chained = !current.chained;
        const next = {
            top: current.top,
            right: chained ? current.top : current.right,
            bottom: chained ? current.top : current.bottom,
            left: chained ? current.top : current.left,
            chained
        };
        this.commitBox(kind, next);
    }

    commitBox(kind, sides) {
        const padding = kind === 'padding' ? this.replaceDesktop('padding', sides) : this.liveSpacing('padding');
        const margin = kind === 'margin' ? this.replaceDesktop('margin', sides) : this.liveSpacing('margin');
        this.emitSpacing({
            active: true,
            padding,
            margin,
            allowPadding: this.allowPadding,
            allowMargin: this.allowMargin
        });
    }

    replaceDesktop(kind, sides) {
        const previous = this.liveSpacing(kind);
        return normalizeSpacing({
            desktop: sides,
            mobile: previous.mobile
        });
    }

    handlePresetChange(event) {
        const section = event.detail?.section;
        if (!section) return;
        this.dispatchEvent(new CustomEvent('sectionchange', { detail: { section } }));
        if (event.detail?.skipBinds) return;
        this.dispatchEvent(new CustomEvent('bindschange', { detail: { binds: section.binds || [] } }));
    }

    handleBindToggle(event) {
        const bind = event.target.dataset.bind;
        const next = new Set(this.binds);
        if (event.target.checked) next.add(bind);
        else next.delete(bind);
        this.dispatchEvent(new CustomEvent('bindschange', { detail: { binds: Array.from(next) } }));
    }

    handleTyped(event) {
        const key = event.target.dataset.target;
        const value = event.target.value || '';
        const card = this.cardFor(key);
        if (card.placed) {
            this.dispatchEvent(new CustomEvent('fallbackchange', { detail: { target: key, fallback: value } }));
        } else {
            this.typed = { ...this.typed, [key]: value };
        }
    }

    handlePlace(event) {
        const key = event.currentTarget.dataset.target;
        this.dispatchEvent(new CustomEvent('place', { detail: { target: key, fallback: this.typed[key] || '' } }));
        this.typed = { ...this.typed, [key]: '' };
    }

    handleUnplace(event) {
        this.dispatchEvent(new CustomEvent('unplace', { detail: { target: event.currentTarget.dataset.target } }));
    }

    handleSectionChange(event) {
        this.dispatchEvent(new CustomEvent('sectionchange', { detail: { section: event.detail.section } }));
    }

    handleNoSections(event) {
        this.dispatchEvent(new CustomEvent('nosections', { detail: { value: !!event.target.checked } }));
    }

    handleNext() {
        this.dispatchEvent(new CustomEvent('next'));
    }
}