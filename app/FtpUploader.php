<?php

namespace App;

use DomainException;
use Illuminate\Support\Facades\Crypt;

class FtpUploader
{
    public function upload(object $profile, string $path, string $format = 'png'): string
    {
        $name = hash_file('sha256', $path);
        $filename = hash('sha256', $name.random_bytes(32)).'.'.$format;
        $stream = fopen($path, 'rb');
        $curl = curl_init("ftp://{$profile->host}:{$profile->port}/{$filename}");
        try {
            curl_setopt_array($curl, [
                CURLOPT_USERNAME => $profile->username,
                CURLOPT_PASSWORD => Crypt::decryptString($profile->password),
                CURLOPT_UPLOAD => true,
                CURLOPT_INFILE => $stream,
                CURLOPT_INFILESIZE => filesize($path),
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FTP_SKIP_PASV_IP => true,
                CURLOPT_CONNECTTIMEOUT => 10,
                CURLOPT_TIMEOUT => $format === 'mp4' ? 1800 : 45,
                CURLOPT_LOW_SPEED_LIMIT => 512,
                CURLOPT_LOW_SPEED_TIME => 30,
            ]);
            if (curl_exec($curl) === false || ! in_array(curl_getinfo($curl, CURLINFO_RESPONSE_CODE), [226, 250], true)) {
                throw new DomainException(match (curl_errno($curl)) {
                    6,7 => 'Нет соединения с FTP. Проверьте хост и порт.',
                    28 => 'Сервер FTP не ответил вовремя.',
                    67 => 'FTP отклонил логин или пароль.',
                    9,25 => 'FTP запретил запись. Проверьте права и свободное место.',
                    default => 'Ошибка передачи FTP. Код '.curl_errno($curl).'.',
                });
            }

            return $profile->domain.'/'.$filename;
        } finally {
            fclose($stream);
        }
    }
}
