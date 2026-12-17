<?php
// Copy this file to config.php and fill in your own values.
// config.php holds passwords: never put it on GitHub (it is listed in .gitignore).
return [
    // From cPanel > MySQL Databases. cPanel adds your account name in front, e.g. "dave_lolas".
    'db_host' => 'localhost',
    'db_name' => 'CPANELUSER_lolas',
    'db_user' => 'CPANELUSER_lolas',
    'db_pass' => 'PUT-THE-DATABASE-PASSWORD-HERE',

    // The address of this folder on the web, ending in a slash. Used in the emails.
    'base_url' => 'https://wherethefuckarewe.com/api/',

    // Who the emails come from. Use an address at your own domain (create it in cPanel > Email Accounts).
    'mail_from' => 'Lola\'s Hiking App <noreply@wherethefuckarewe.com>',

    // Web pages and apps that may talk to this server.
    'allowed_origins' => [
        'https://wherethefuckarewe.com',
        'https://www.wherethefuckarewe.com',
        'https://desertsoliloquy.github.io',
        'capacitor://localhost', // the iPhone app
        'https://localhost',     // the Android app
        'http://localhost',
    ],

    // The largest track (compressed) a person may upload, in megabytes.
    // Your host's PHP "post_max_size" must be at least this big.
    'max_track_mb' => 32,

    // Any long random text. It scrambles IP addresses in the login-attempt log.
    'secret' => 'PUT-ANY-LONG-RANDOM-TEXT-HERE',
];
