export async function attachmentBlob(request, id) {
  const result = await request('attachment',{id});
  if (result.blob) return result.blob;
  const response = await fetch(result.url,{
    credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error('HTTP '+response.status);
  return response.blob();
}
