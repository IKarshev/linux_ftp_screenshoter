<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class FtpRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'id' => ['nullable', 'integer', 'exists:ftp_profiles,id'],
            'name' => ['required', 'string', 'max:80', Rule::unique('ftp_profiles')->ignore($this->integer('id'))],
            'host' => ['required', 'string', 'max:253', 'regex:/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/iD'],
            'port' => ['required', 'integer', 'between:1,65535'],
            'username' => ['required', 'string', 'max:255', 'not_regex:/[\r\n\x00]/'],
            'password' => ['nullable', 'string', 'max:1024', 'not_regex:/[\r\n\x00]/'],
            'domain' => ['required', 'url:http,https', 'max:255', 'regex:~^https?://[a-zA-Z0-9.-]+(:[0-9]+)?/?$~D'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.unique' => 'Профиль с таким названием уже есть.',
            'host.regex' => 'Укажите IP или имя хоста без протокола и пути.',
            'domain.*' => 'Укажите адрес сайта с https:// или http:// без пути.',
            'port.*' => 'Укажите порт от 1 до 65535.',
            'required' => 'Заполните все обязательные поля.',
        ];
    }
}
