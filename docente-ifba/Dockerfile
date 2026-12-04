FROM php:8.3-apache
RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev && docker-php-ext-install pdo_pgsql && rm -rf /var/lib/apt/lists/*
COPY . /var/www/app
RUN sed -ri 's!/var/www/html!/var/www/app/public!g' /etc/apache2/sites-available/000-default.conf && printf '<Directory /var/www/app/public>\nRequire all granted\nOptions -Indexes\n</Directory>\n' > /etc/apache2/conf-available/docente.conf && a2enconf docente && printf 'post_max_size=20M\nupload_max_filesize=16M\ndisplay_errors=Off\n' > /usr/local/etc/php/conf.d/docente.ini
