// Legacy preview links now route to the actual store or authenticated admin shell.
const params = new URLSearchParams(location.search);
if (params.get('view') === 'admin') {
  location.replace(`${import.meta.env.DEV ? '/admin.html' : '/admin'}?tab=loyalty-preview`);
} else {
  const next = new URLSearchParams({ demo: '1' });
  const code = params.get('ref');
  if (code) next.set('demoRef', code);
  location.replace(`/#allpoints?${next.toString()}`);
}
