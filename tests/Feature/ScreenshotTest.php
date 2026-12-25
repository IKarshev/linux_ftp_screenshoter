<?php

use App\FtpUploader;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

test('profiles keep encrypted credentials private and switch persistently', function () {
    $this->postJson('/profiles', ftpFixture())->assertOk();
    $first = DB::table('ftp_profiles')->first();
    expect(Crypt::decryptString($first->password))->toBe('secret-test');
    $this->get('/')->assertOk()->assertDontSee('secret-test')->assertDontSee($first->password);
    $this->postJson('/profiles', ['name' => 'Two', ...array_diff_key(ftpFixture(), ['name' => 1])])->assertOk();
    $this->getJson('/profiles')->assertJsonCount(2)->assertJsonMissingPath('0.password');
    $this->postJson('/upload/'.$first->id)->assertConflict();
    $this->postJson('/profiles/'.$first->id.'/activate')->assertNoContent();
    $this->assertDatabaseHas('ftp_profiles', ['id' => $first->id, 'active' => 1]);
    expect(DB::table('ftp_profiles')->where('active', 1)->count())->toBe(1);
    $edit = [...ftpFixture(), 'id' => $first->id, 'password' => ''];
    $this->postJson('/profiles', [...$edit, 'host' => 'other.test'])->assertUnprocessable();
    $this->postJson('/profiles', $edit)->assertOk();
    $this->assertDatabaseHas('ftp_profiles', ['password' => $first->password]);
    $this->deleteJson('/profiles/'.$first->id)->assertNoContent();
    $this->assertDatabaseHas('ftp_profiles', ['name' => 'Two', 'active' => 1]);
});

test('upload failures return a readable error without a link', function () {
    $this->postJson('/profiles', ftpFixture())->assertOk();
    $id = DB::table('ftp_profiles')->value('id');
    $this->mock(FtpUploader::class)->shouldReceive('upload')->once()->andThrow(new DomainException('FTP отказал'));
    $this->postJson('/upload/'.$id, ['image' => UploadedFile::fake()->create('shot.png', 10, 'image/png')])->assertStatus(502)->assertExactJson(['message' => 'FTP отказал']);
});
