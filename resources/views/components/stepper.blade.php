@props(['value', 'less', 'more', 'label', 'set' => null, 'remove' => false, 'size' => 'size-11'])
{{--
    Control de cantidad: menos, número y más. Los argumentos son expresiones de Alpine, como en x-sheet.
    Con remove, el menos pasa a bote de basura cuando queda uno; sin remove, el uno es el mínimo.
    Con set, el número se puede escribir (la expresión recibe $event) para pedir 12 sin tocar 11 veces.
--}}
<div {{ $attributes->merge(['class' => 'inline-flex items-center gap-1']) }} role="group" :aria-label="'Cantidad de ' + ({{ $label }})">
    <button type="button" class="btn-icon {{ $size }}" @click="{{ $less }}" @unless ($remove) :disabled="({{ $value }}) <= 1" @endunless
            :aria-label="{{ $remove ? "(({$value}) <= 1 ? 'Quitar ' : 'Menos ') + ({$label})" : "'Menos ' + ({$label})" }}">
        @if ($remove)
            <x-icon name="trash" class="size-4" x-show="({{ $value }}) <= 1" />
            <x-icon name="minus" class="size-4" x-show="({{ $value }}) > 1" />
        @else
            <x-icon name="minus" class="size-4" />
        @endif
    </button>
    @if ($set)
        <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off"
               class="num h-10 w-10 rounded-lg border border-transparent bg-transparent p-0 text-center text-lg text-ink focus:border-ink focus:bg-surface focus:outline-none"
               :value="{{ $value }}" @focus="$event.target.select()" @change="{{ $set }}; $event.target.value = {{ $value }}"
               :aria-label="'Cantidad de ' + ({{ $label }})">
    @else
        <span class="num w-8 text-center text-lg" x-text="{{ $value }}"></span>
    @endif
    <button type="button" class="btn-icon {{ $size }}" @click="{{ $more }}" :aria-label="'Más ' + ({{ $label }})">
        <x-icon name="plus" class="size-4" />
    </button>
</div>
