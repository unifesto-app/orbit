import { Redirect } from 'expo-router';

// heyorbit.in/app, the web's "get the app" link: with Orbit installed it opens here (iOS Universal Link, Android App
// Link: app.json's applinks:heyorbit.in and intent filter, web's deploy/Caddyfile), and Orbit opens on Home.
export default function GetTheApp() {
  return <Redirect href="/" />;
}
