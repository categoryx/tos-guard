// Signs the user in with their Claude subscription from inside this app.
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const AUTHORIZE = 'https://claude.ai/oauth/authorize';
export function loginUrl(state) {
  return `${AUTHORIZE}?client_id=${CLIENT_ID}&response_type=code&state=${state}`;
}
