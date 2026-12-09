<script lang="ts">
	import Printer from '@lucide/svelte/icons/printer';
	import Share2 from '@lucide/svelte/icons/share-2';
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';

	let { title }: { title: string } = $props();

	async function share() {
		const url = location.href;
		if (navigator.share) {
			try {
				await navigator.share({ title, url });
				return;
			} catch (error) {
				if (error instanceof DOMException && error.name === 'AbortError') return;
			}
		}
		try {
			await navigator.clipboard.writeText(url);
			toast.success(m.link_copied());
		} catch {
			toast.error(m.copy_link_error());
		}
	}
</script>

<div data-no-print class="flex flex-wrap gap-2">
	<Button variant="secondary" onclick={() => window.print()}
		><Printer aria-hidden="true" />{m.print_page()}</Button
	>
	<Button variant="tertiary" onclick={share}><Share2 aria-hidden="true" />{m.share_page()}</Button>
</div>
