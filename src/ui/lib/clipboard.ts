export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for webviews where the async clipboard API is unavailable.
    const temporaryBox = document.createElement('textarea');
    temporaryBox.value = text;
    temporaryBox.style.position = 'fixed';
    temporaryBox.style.opacity = '0';
    document.body.appendChild(temporaryBox);
    temporaryBox.select();
    const copied = document.execCommand('copy');
    temporaryBox.remove();
    return copied;
  }
}
