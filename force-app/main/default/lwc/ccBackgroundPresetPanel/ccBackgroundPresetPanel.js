import { LightningElement, api } from 'lwc';
import {
    clone,
    uuid,
    isHexColor,
    defaultBackground,
    normalizeBackground,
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
    formError = '';
    _section = null;

    @api
    get section() {
        return this._section;
    }
    set section(next) {
        if (next?.sectionId !== this._section?.sectionId) this.defining = false;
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
                    detail: preset.hex
                }))
            },
            {
                key: 'gradient',
                title: 'Gradient',
                allowCustom: presets.allowCustom.gradient,
                items: presets.gradients.map(preset => item('gradient', preset, {
                    hasSwatch: true,
                    swatchStyle: `background-image:${preset.css}`,
                    detail: preset.css
                }))
            },
            {
                key: 'image',
                title: 'Image',
                allowCustom: presets.allowCustom.image,
                items: presets.images.map(preset => item('image', preset, {
                    imageUrl: preset.desktop?.url || '',
                    hasImage: !!preset.desktop?.url,
                    detail: preset.desktop?.url || 'No image'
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
        this.defining = true;
    }

    handleCancel() {
        this.defining = false;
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

    handleHex(event) {
        this.hex = this.fieldValue(event);
    }

    handleColorPicker(event) {
        this.hex = this.fieldValue(event) || this.hex;
    }

    handleAngle(event) {
        this.angle = Number(this.fieldValue(event)) || 0;
    }

    handleCss(event) {
        this.cssText = this.fieldValue(event);
    }

    handleStopColor(event) {
        const index = Number(event.target.dataset.index);
        const color = this.fieldValue(event);
        this.stops = this.stops.map((stop, position) => position === index ? { ...stop, color } : stop);
    }

    handleStopPosition(event) {
        const index = Number(event.target.dataset.index);
        const positionValue = Number(this.fieldValue(event)) || 0;
        this.stops = this.stops.map((stop, position) => position === index ? { ...stop, position: positionValue } : stop);
    }

    handleAddStop() {
        this.stops = [...this.stops, { key: uuid().slice(0, 8), color: '#ffffff', position: 100 }];
    }

    handleRemoveStop(event) {
        const index = Number(event.currentTarget.dataset.index);
        if (this.stops.length <= 2) return;
        this.stops = this.stops.filter((_, position) => position !== index);
    }

    handleDesktopImage(event) {
        const value = event.detail.value || {};
        this.desktop = { ...this.desktop, source: value.source, url: value.url, contentId: value.contentId };
    }

    handleMobileImage(event) {
        const value = event.detail.value || {};
        this.mobile = { ...this.mobile, source: value.source, url: value.url, contentId: value.contentId };
    }

    handleImageField(event) {
        const side = event.target.dataset.side;
        const field = event.target.dataset.field;
        const value = event.detail?.value !== undefined ? event.detail.value : event.target.value;
        const current = side === 'mobile' ? this.mobile : this.desktop;
        const next = { ...current, [field]: value };
        if (side === 'mobile') this.mobile = next;
        else this.desktop = next;
    }

    handleMobileSame(event) {
        this.mobile = { ...this.mobile, useDesktopImage: !!event.target.checked };
    }

    handleSave() {
        const label = this.label.trim();
        if (!label) {
            this.formError = 'Name the preset before saving.';
            return;
        }
        const id = uuid().slice(0, 8);
        if (this.presetType === 'color') {
            const hex = expandHex(this.hex);
            if (!hex) {
                this.formError = 'Enter a hex color such as #0176d3.';
                return;
            }
            this.commit(presets => presets.colors.push({ id, label, hex }), null, true);
            return;
        }
        if (this.presetType === 'gradient') {
            const css = this.gradientCss;
            if (!/gradient\(/i.test(css)) {
                this.formError = 'Build a gradient or paste CSS that contains gradient(...).';
                return;
            }
            const fallbackColor = firstHex(css) || '#ffffff';
            this.commit(presets => presets.gradients.push({ id, label, css, fallbackColor }), null, true);
            return;
        }
        if (!this.desktop.url) {
            this.formError = 'Choose a desktop image before saving.';
            return;
        }
        if (!this.mobile.useDesktopImage && !this.mobile.url) {
            this.formError = 'Choose a mobile image, or use the desktop image.';
            return;
        }
        const desktop = { ...this.desktop };
        const mobile = { ...this.mobile };
        this.commit(presets => presets.images.push({ id, label, desktop, mobile }), null, true);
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
            this.formError = '';
        }
        this.dispatchEvent(new CustomEvent('change', { detail: { section } }));
    }
}
