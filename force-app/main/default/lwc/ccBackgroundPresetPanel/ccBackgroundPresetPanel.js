import { LightningElement, api } from 'lwc';
import {
    clone,
    uuid,
    isHexColor,
    defaultBackground,
    normalizeBackground,
    normalizePseudoElements,
    backgroundImageFromPreset
} from 'c/ccTemplateSchema';
import { isolateNativeEvents } from 'c/ccEventGuard';

const TYPE_OPTIONS = [
    { label: 'Color', value: 'color' },
    { label: 'Gradient', value: 'gradient' },
    { label: 'Image', value: 'image' }
];
const SIZE_OPTIONS = ['cover', 'contain', 'auto', '100% 100%'].map(value => ({ label: value, value }));
const REPEAT_OPTIONS = ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'].map(value => ({ label: value, value }));

function emptyImage(useDesktopImage) {
    return {
        source: 'url',
        url: null,
        contentId: null,
        size: 'cover',
        repeat: 'no-repeat',
        positionX: 'center',
        positionY: 'center',
        useDesktopImage: !!useDesktopImage
    };
}

function expandHex(value) {
    const text = String(value || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(text)) return text.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(text)) {
        return `#${[...text.slice(1)].map(char => char + char).join('')}`.toLowerCase();
    }
    return '';
}

function firstHex(css) {
    const match = String(css || '').match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/);
    return match ? expandHex(match[0]) : '';
}

/** Turn a builder-shaped linear-gradient back into angle and stops. Anything else stays as pasted CSS. */
function parseLinearGradient(css) {
    const match = String(css || '').trim().match(/^linear-gradient\(\s*(-?\d+(?:\.\d+)?)deg\s*,\s*(.+)\)$/i);
    if (!match) return null;
    const stops = match[2].split(',').map(part => {
        const stop = part.trim().match(/^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})\s+(\d+(?:\.\d+)?)%$/);
        if (!stop) return null;
        return { color: expandHex(stop[1]), position: Number(stop[2]) };
    });
    if (stops.length < 2 || stops.some(stop => !stop)) return null;
    return { angle: Number(match[1]) || 0, stops };
}

function imageFrom(source, useDesktopImage) {
    const base = emptyImage(useDesktopImage);
    if (!source || typeof source !== 'object') return base;
    return {
        ...base,
        source: source.source || base.source,
        url: source.url || null,
        contentId: source.contentId || null,
        size: source.size || base.size,
        repeat: source.repeat || base.repeat,
        positionX: source.positionX || base.positionX,
        positionY: source.positionY || base.positionY,
        useDesktopImage: source.useDesktopImage !== undefined ? !!source.useDesktopImage : base.useDesktopImage
    };
}

function listKeyFor(kind) {
    if (kind === 'color') return 'colors';
    if (kind === 'gradient') return 'gradients';
    return 'images';
}

function presetsOf(section) {
    const presets = section?.presets || {};
    return {
        colors: presets.colors || [],
        gradients: presets.gradients || [],
        images: presets.images || [],
        allowCustom: {
            color: !!presets.allowCustom?.color,
            gradient: !!presets.allowCustom?.gradient,
            image: !!presets.allowCustom?.image
        }
    };
}

/**
 * Background tab of zone settings. Authors save color, gradient and image presets,
 * mark one as the default, and choose whether marketers may enter a custom value.
 * Emits change { section }.
 */
export default class CcBackgroundPresetPanel extends LightningElement {
    connectedCallback() {
        isolateNativeEvents(this);
    }

    @api disabled = false;
    typeOptions = TYPE_OPTIONS;
    sizeOptions = SIZE_OPTIONS;
    repeatOptions = REPEAT_OPTIONS;
    defining = false;
    editingId = null;
    presetType = 'color';
    label = '';
    hex = '#0176d3';
    angle = 90;
    stops = [
        { key: 's0', color: '#ffffff', position: 0 },
        { key: 's1', color: '#0176d3', position: 100 }
    ];
    cssText = '';
    desktop = emptyImage(false);
    mobile = emptyImage(true);
    differentForDark = false;
    darkHex = '#181818';
    darkAngle = 90;
    darkStops = [
        { key: 'd0', color: '#181818', position: 0 },
        { key: 'd1', color: '#0176d3', position: 100 }
    ];
    darkCssText = '';
    darkDesktop = emptyImage(false);
    darkMobile = emptyImage(true);
    formError = '';
    _section = null;

    @api
    get section() {
        return this._section;
    }
    set section(next) {
        if (next?.sectionId !== this._section?.sectionId) {
            this.defining = false;
            this.editingId = null;
        }
        this._section = next;
    }

    get presets() {
        return presetsOf(this._section);
    }

    get hasPresets() {
        const presets = this.presets;
        return presets.colors.length + presets.gradients.length + presets.images.length > 0;
    }

    get showEmptyAction() {
        return !this.hasPresets && !this.defining;
    }

    get showDefineButton() {
        return this.hasPresets && !this.defining;
    }

    get editing() {
        return !!this.editingId;
    }

    get typeDisabled() {
        return this.disabled || this.editing;
    }

    get saveLabel() {
        return this.editing ? 'Save changes' : 'Save preset';
    }

    get isColor() {
        return this.defining && this.presetType === 'color';
    }

    get isGradient() {
        return this.defining && this.presetType === 'gradient';
    }

    get isImage() {
        return this.defining && this.presetType === 'image';
    }

    get colorPickerValue() {
        return expandHex(this.hex) || '#0176d3';
    }

    get builtGradient() {
        const stops = this.stops
            .filter(stop => isHexColor(stop.color))
            .map(stop => `${expandHex(stop.color)} ${Math.max(0, Math.min(100, Number(stop.position) || 0))}%`)
            .join(', ');
        return stops ? `linear-gradient(${Number(this.angle) || 0}deg, ${stops})` : '';
    }

    get gradientCss() {
        const pasted = String(this.cssText || '').trim();
        return /gradient\(/i.test(pasted) ? pasted : this.builtGradient;
    }

    get gradientPreviewStyle() {
        return this.gradientCss ? `background-image:${this.gradientCss}` : '';
    }

    get stopRows() {
        const removable = this.stops.length > 2;
        return this.stops.map((stop, index) => ({ ...stop, index, removable }));
    }

    get mobileUsesDesktop() {
        return this.mobile.useDesktopImage !== false;
    }

    get showMobileImage() {
        return !this.mobileUsesDesktop;
    }

    get darkColorPickerValue() {
        return expandHex(this.darkHex) || '#181818';
    }

    get darkBuiltGradient() {
        const stops = this.darkStops
            .filter(stop => isHexColor(stop.color))
            .map(stop => `${expandHex(stop.color)} ${Math.max(0, Math.min(100, Number(stop.position) || 0))}%`)
            .join(', ');
        return stops ? `linear-gradient(${Number(this.darkAngle) || 0}deg, ${stops})` : '';
    }

    get darkGradientCss() {
        const pasted = String(this.darkCssText || '').trim();
        return /gradient\(/i.test(pasted) ? pasted : this.darkBuiltGradient;
    }

    get darkGradientPreviewStyle() {
        return this.darkGradientCss ? `background-image:${this.darkGradientCss}` : '';
    }

    get darkStopRows() {
        const removable = this.darkStops.length > 2;
        return this.darkStops.map((stop, index) => ({ ...stop, index, removable }));
    }

    get darkMobileUsesDesktop() {
        return this.darkMobile.useDesktopImage !== false;
    }

    get showDarkMobileImage() {
        return !this.darkMobileUsesDesktop;
    }

    get pseudo() {
        return normalizePseudoElements(this._section?.pseudoElements);
    }

    get beforeEnabled() {
        return this.pseudo.before.enabled;
    }

    get afterEnabled() {
        return this.pseudo.after.enabled;
    }

    get beforeCss() {
        return this.pseudo.before.css;
    }

    get afterCss() {
        return this.pseudo.after.css;
    }

    get pseudoPlaceholder() {
        return "content: '';\nposition: absolute;\nwidth: 100%;\nheight: 100%;\nbackground-color: #000000;\nfilter: none;";
    }

    get groups() {
        const background = this._section?.defaults?.background || {};
        const presets = this.presets;
        const item = (kind, preset, extra) => ({
            ...extra,
            key: `${kind}-${preset.id}`,
            id: preset.id,
            kind,
            label: preset.label,
            isDefault: this.isDefault(kind, preset.id, background),
            itemClass: `cc-preset__item${this.isDefault(kind, preset.id, background) ? ' cc-preset__item_default' : ''}`
        });
        return [
            {
                key: 'color',
                title: 'Color',
                allowCustom: presets.allowCustom.color,
                items: presets.colors.map(preset => item('color', preset, {
                    hasSwatch: true,
                    swatchStyle: `background:${preset.hex}`,
                    detail: preset.dark?.hex ? `${preset.hex} · dark ${preset.dark.hex}` : preset.hex
                }))
            },
            {
                key: 'gradient',
                title: 'Gradient',
                allowCustom: presets.allowCustom.gradient,
                items: presets.gradients.map(preset => item('gradient', preset, {
                    hasSwatch: true,
                    swatchStyle: `background-image:${preset.css}`,
                    detail: preset.dark?.css ? `${preset.css} · dark mode` : preset.css
                }))
            },
            {
                key: 'image',
                title: 'Image',
                allowCustom: presets.allowCustom.image,
                items: presets.images.map(preset => item('image', preset, {
                    imageUrl: preset.desktop?.url || '',
                    hasImage: !!preset.desktop?.url,
                    detail: preset.dark ? `${preset.desktop?.url || 'No image'} · dark mode` : (preset.desktop?.url || 'No image')
                }))
            }
        ].filter(group => group.items.length);
    }

    isDefault(kind, id, background) {
        if (kind === 'color') return background.mode === 'color' && background.colorPresetId === id;
        if (kind === 'gradient') return background.mode === 'gradient' && background.gradientPresetId === id;
        return background.mode === 'image' && background.imagePresetId === id;
    }

    handleDefine() {
        this.formError = '';
        this.editingId = null;
        this.presetType = 'color';
        this.label = '';
        this.hex = '#0176d3';
        this.angle = 90;
        this.stops = [
            { key: 's0', color: '#ffffff', position: 0 },
            { key: 's1', color: '#0176d3', position: 100 }
        ];
        this.cssText = '';
        this.desktop = emptyImage(false);
        this.mobile = emptyImage(true);
        this.differentForDark = false;
        this.darkHex = '#181818';
        this.darkAngle = 90;
        this.darkStops = [
            { key: 'd0', color: '#181818', position: 0 },
            { key: 'd1', color: '#0176d3', position: 100 }
        ];
        this.darkCssText = '';
        this.darkDesktop = emptyImage(false);
        this.darkMobile = emptyImage(true);
        this.defining = true;
    }

    handleEdit(event) {
        const { kind, id } = event.currentTarget.dataset;
        const presets = this.presets;
        const preset = (presets[listKeyFor(kind)] || []).find(item => item.id === id);
        if (!preset) return;
        this.handleDefine();
        this.editingId = preset.id;
        this.presetType = kind;
        this.label = preset.label || '';
        if (kind === 'color') this.loadColor(preset);
        else if (kind === 'gradient') this.loadGradient(preset);
        else this.loadImage(preset);
        this.formError = '';
        Promise.resolve().then(() => {
            this.template.querySelector('.cc-preset')?.scrollIntoView({ block: 'start' });
        });
    }

    loadColor(preset) {
        this.hex = preset.hex || '#0176d3';
        this.differentForDark = isHexColor(preset.dark?.hex);
        this.darkHex = this.differentForDark ? preset.dark.hex : (expandHex(this.hex) || '#181818');
    }

    loadGradient(preset) {
        const parsed = parseLinearGradient(preset.css);
        if (parsed) {
            this.angle = parsed.angle;
            this.stops = parsed.stops.map((stop, index) => ({ key: `s${index}`, ...stop }));
            this.cssText = '';
        } else {
            this.cssText = preset.css || '';
        }
        const darkParsed = parseLinearGradient(preset.dark?.css);
        this.differentForDark = !!preset.dark?.css;
        if (darkParsed) {
            this.darkAngle = darkParsed.angle;
            this.darkStops = darkParsed.stops.map((stop, index) => ({ key: `d${index}`, ...stop }));
            this.darkCssText = '';
        } else if (preset.dark?.css) {
            this.darkCssText = preset.dark.css;
        }
    }

    loadImage(preset) {
        this.desktop = imageFrom(preset.desktop, false);
        this.mobile = imageFrom(preset.mobile, true);
        const dark = preset.dark;
        this.differentForDark = !!(dark?.desktop || dark?.mobile);
        if (this.differentForDark) {
            this.darkDesktop = imageFrom(dark.desktop, false);
            this.darkMobile = imageFrom(dark.mobile, true);
        }
    }

    handleCancel() {
        this.defining = false;
        this.editingId = null;
        this.formError = '';
    }

    handleType(event) {
        this.presetType = event.detail.value;
        this.formError = '';
    }

    fieldValue(event) {
        return event.detail?.value !== undefined ? event.detail.value : (event.target.value || '');
    }

    handleLabel(event) {
        this.label = this.fieldValue(event);
    }

    isDark(event) {
        return event.currentTarget?.dataset?.theme === 'dark' || event.target?.dataset?.theme === 'dark';
    }

    handleDarkToggle(event) {
        const on = event.detail?.checked !== undefined ? !!event.detail.checked : !!event.target.checked;
        this.differentForDark = on;
        if (!on) return;
        this.darkHex = expandHex(this.hex) || this.darkHex;
        this.darkAngle = this.angle;
        this.darkStops = this.stops.map(stop => ({ ...stop, key: `d-${stop.key}` }));
        this.darkCssText = this.cssText;
        this.darkDesktop = { ...this.desktop };
        this.darkMobile = { ...this.mobile };
    }

    handleHex(event) {
        if (this.isDark(event)) this.darkHex = this.fieldValue(event);
        else this.hex = this.fieldValue(event);
    }

    handleColorPicker(event) {
        const value = this.fieldValue(event);
        if (this.isDark(event)) this.darkHex = value || this.darkHex;
        else this.hex = value || this.hex;
    }

    handleAngle(event) {
        const value = Number(this.fieldValue(event)) || 0;
        if (this.isDark(event)) this.darkAngle = value;
        else this.angle = value;
    }

    handleCss(event) {
        if (this.isDark(event)) this.darkCssText = this.fieldValue(event);
        else this.cssText = this.fieldValue(event);
    }

    stopsFor(event) {
        return this.isDark(event) ? this.darkStops : this.stops;
    }

    setStops(event, stops) {
        if (this.isDark(event)) this.darkStops = stops;
        else this.stops = stops;
    }

    handleStopColor(event) {
        const index = Number(event.target.dataset.index);
        const color = this.fieldValue(event);
        this.setStops(event, this.stopsFor(event).map((stop, position) => position === index ? { ...stop, color } : stop));
    }

    handleStopPosition(event) {
        const index = Number(event.target.dataset.index);
        const positionValue = Number(this.fieldValue(event)) || 0;
        this.setStops(event, this.stopsFor(event).map((stop, position) => position === index ? { ...stop, position: positionValue } : stop));
    }

    handleAddStop(event) {
        const stops = this.stopsFor(event);
        this.setStops(event, [...stops, { key: uuid().slice(0, 8), color: '#ffffff', position: 100 }]);
    }

    handleRemoveStop(event) {
        const index = Number(event.currentTarget.dataset.index);
        const stops = this.stopsFor(event);
        if (stops.length <= 2) return;
        this.setStops(event, stops.filter((_, position) => position !== index));
    }

    imageKey(event, side) {
        const dark = this.isDark(event);
        if (side === 'mobile') return dark ? 'darkMobile' : 'mobile';
        return dark ? 'darkDesktop' : 'desktop';
    }

    handleDesktopImage(event) {
        const value = event.detail.value || {};
        const key = this.imageKey(event, 'desktop');
        this[key] = { ...this[key], source: value.source, url: value.url, contentId: value.contentId };
    }

    handleMobileImage(event) {
        const value = event.detail.value || {};
        const key = this.imageKey(event, 'mobile');
        this[key] = { ...this[key], source: value.source, url: value.url, contentId: value.contentId };
    }

    handleImageField(event) {
        const field = event.target.dataset.field;
        const value = event.detail?.value !== undefined ? event.detail.value : event.target.value;
        const key = this.imageKey(event, event.target.dataset.side);
        this[key] = { ...this[key], [field]: value };
    }

    handleMobileSame(event) {
        const key = this.imageKey(event, 'mobile');
        this[key] = { ...this[key], useDesktopImage: !!event.target.checked };
    }

    handleSave() {
        const label = this.label.trim();
        if (!label) {
            this.formError = 'Name the preset before saving.';
            return;
        }
        const id = this.editingId || uuid().slice(0, 8);
        let preset;
        if (this.presetType === 'color') {
            const hex = expandHex(this.hex);
            if (!hex) {
                this.formError = 'Enter a hex color such as #0176d3.';
                return;
            }
            preset = { id, label, hex };
            if (this.differentForDark) {
                const darkHex = expandHex(this.darkHex);
                if (!darkHex) {
                    this.formError = 'Enter a dark-mode hex color such as #181818.';
                    return;
                }
                preset.dark = { hex: darkHex };
            }
        } else if (this.presetType === 'gradient') {
            const css = this.gradientCss;
            if (!/gradient\(/i.test(css)) {
                this.formError = 'Build a gradient or paste CSS that contains gradient(...).';
                return;
            }
            preset = { id, label, css, fallbackColor: firstHex(css) || '#ffffff' };
            if (this.differentForDark) {
                const darkCss = this.darkGradientCss;
                if (!/gradient\(/i.test(darkCss)) {
                    this.formError = 'Build a dark-mode gradient or paste CSS that contains gradient(...).';
                    return;
                }
                preset.dark = { css: darkCss, fallbackColor: firstHex(darkCss) || '#181818' };
            }
        } else {
            if (!this.desktop.url) {
                this.formError = 'Choose a desktop image before saving.';
                return;
            }
            if (!this.mobile.useDesktopImage && !this.mobile.url) {
                this.formError = 'Choose a mobile image, or use the desktop image.';
                return;
            }
            preset = { id, label, desktop: { ...this.desktop }, mobile: { ...this.mobile } };
            if (this.differentForDark) {
                if (!this.darkDesktop.url) {
                    this.formError = 'Choose a dark-mode desktop image before saving.';
                    return;
                }
                if (!this.darkMobile.useDesktopImage && !this.darkMobile.url) {
                    this.formError = 'Choose a dark-mode mobile image, or use the dark desktop image.';
                    return;
                }
                preset.dark = { desktop: { ...this.darkDesktop }, mobile: { ...this.darkMobile } };
            }
        }
        const listKey = listKeyFor(this.presetType);
        const editingId = this.editingId;
        const kind = this.presetType;
        this.commit(presets => {
            if (!editingId) {
                presets[listKey].push(preset);
                return;
            }
            const index = presets[listKey].findIndex(item => item.id === editingId);
            if (index >= 0) presets[listKey][index] = preset;
            else presets[listKey].push(preset);
        }, section => {
            if (editingId && this.isDefault(kind, editingId, section.defaults?.background || {})) {
                section.defaults = { ...(section.defaults || {}) };
                section.defaults.background = this.backgroundFor(kind, editingId, presetsOf(section));
            }
        }, true);
    }

    commitPseudo(name, patch) {
        const section = clone(this._section) || {};
        const pseudo = normalizePseudoElements(section.pseudoElements);
        pseudo[name] = { ...pseudo[name], ...patch };
        section.pseudoElements = pseudo;
        this.dispatchEvent(new CustomEvent('change', { detail: { section, skipBinds: true } }));
    }

    handlePseudoToggle(event) {
        const name = event.target.dataset.pseudo;
        if (name !== 'before' && name !== 'after') return;
        const enabled = event.detail?.checked !== undefined ? !!event.detail.checked : !!event.target.checked;
        this.commitPseudo(name, { enabled });
    }

    handlePseudoCss(event) {
        const name = event.target.dataset.pseudo;
        if (name !== 'before' && name !== 'after') return;
        this.commitPseudo(name, { css: this.fieldValue(event) });
    }

    handleAllow(event) {
        const kind = event.target.dataset.kind;
        const checked = !!event.target.checked;
        this.commit(presets => {
            presets.allowCustom[kind] = checked;
        });
    }

    handleDefault(event) {
        const { kind, id } = event.target.dataset;
        const checked = !!event.target.checked;
        this.commit(presets => presets, section => {
            section.defaults = { ...(section.defaults || {}) };
            section.defaults.background = checked
                ? this.backgroundFor(kind, id, presetsOf(section))
                : normalizeBackground({ ...defaultBackground(), mode: 'none' });
        });
    }

    handleRemove(event) {
        const { kind, id } = event.currentTarget.dataset;
        const listKey = kind === 'color' ? 'colors' : kind === 'gradient' ? 'gradients' : 'images';
        this.commit(presets => {
            presets[listKey] = presets[listKey].filter(preset => preset.id !== id);
        }, section => {
            if (this.isDefault(kind, id, section.defaults?.background || {})) {
                section.defaults = { ...(section.defaults || {}), background: normalizeBackground({ ...defaultBackground(), mode: 'none' }) };
            }
        });
    }

    backgroundFor(kind, id, presets) {
        if (kind === 'color') {
            const preset = presets.colors.find(item => item.id === id);
            return normalizeBackground({ ...defaultBackground(), mode: 'color', colorPresetId: id, color: preset?.hex || null });
        }
        if (kind === 'gradient') {
            const preset = presets.gradients.find(item => item.id === id);
            return normalizeBackground({
                ...defaultBackground(),
                mode: 'gradient',
                gradientPresetId: id,
                gradient: { css: preset?.css || null, fallbackColor: preset?.fallbackColor || null }
            });
        }
        const preset = presets.images.find(item => item.id === id);
        return normalizeBackground({
            ...defaultBackground(),
            mode: 'image',
            imagePresetId: id,
            image: preset ? backgroundImageFromPreset(preset) : defaultBackground().image
        });
    }

    commit(mutatePresets, after, close) {
        const section = clone(this._section) || {};
        section.presets = presetsOf(section);
        mutatePresets(section.presets);
        if (after) after(section);
        const hasBackground = section.presets.colors.length
            || section.presets.gradients.length
            || section.presets.images.length
            || section.presets.allowCustom.color
            || section.presets.allowCustom.gradient
            || section.presets.allowCustom.image;
        const binds = new Set(section.binds || []);
        if (hasBackground) binds.add('background');
        else binds.delete('background');
        section.binds = Array.from(binds);
        if (close) {
            this.defining = false;
            this.editingId = null;
            this.formError = '';
        }
        this.dispatchEvent(new CustomEvent('change', { detail: { section } }));
    }
}
