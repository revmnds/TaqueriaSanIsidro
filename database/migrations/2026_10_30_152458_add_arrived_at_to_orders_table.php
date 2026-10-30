<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Cuándo avisó el cliente que ya llegó por su pedido en línea (para recoger o comer aquí). */
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->timestamp('arrived_at')->nullable()->after('ready_at');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn('arrived_at');
        });
    }
};
