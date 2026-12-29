apex.jQuery( apex.gPageContext$ ).on( "apexreadyend", function( e ) {
    apex.jQuery('.s-g-container').each(function(){
        kanban.initialize('#'+this.id,this.getAttribute('dropitemajax'),this.getAttribute('dropgroupajax'))
    });
} ); 


var kanban = (function ($) {

    /* Compare attribute values instead of building a selector, so that keys may contain any character */
    function byAttr($elements, name, value) {
        return $elements.filter(function () {
            return value != null && this.getAttribute(name) === String(value);
        });
    }

    /* An attribute fed by a page item may be escaped twice (&quot;). The result is only parsed, never rendered. */
    function unescapeHTML(text) {
        return new DOMParser().parseFromString(text, 'text/html').documentElement.textContent;
    }

    /* Returns the valid columns, or null when the definition is unusable */
    function parseColumns(source) {
        var list = source;
        if (typeof source === 'string') {
            try {
                list = JSON.parse(source);
            } catch (e) {
                try {
                    list = JSON.parse(unescapeHTML(source));
                } catch (ignore) {
                    apex.debug.error('Kanban: Columns (JSON) is not valid JSON. ' + e.message);
                    return null;
                }
            }
        }
        if (!Array.isArray(list)) {
            apex.debug.error('Kanban: Columns (JSON) must be an array of columns');
            return null;
        }
        var seen = new Set();
        var columns = [];
        list.forEach(function (item, index) {
            var column = {};
            /* json_object(*) returns uppercase keys */
            Object.keys(item || {}).forEach(function (key) {
                column[key.toLowerCase()] = item[key] == null ? '' : String(item[key]).trim();
            });
            if (!column.id || seen.has(column.id)) {
                apex.debug.warn('Kanban: column ' + (index + 1) + ' ignored, its id is ' + (column.id ? 'already used' : 'missing'));
                return;
            }
            seen.add(column.id);
            if (column.color && !CSS.supports('color', column.color)) {
                apex.debug.warn('Kanban: invalid color for column ' + column.id);
                column.color = '';
            }
            if (/(^|\s)fa-/.test(column.icon) && !/(^|\s)fa(\s|$)/.test(column.icon)) {
                column.icon = 'fa ' + column.icon;
            }
            columns.push(column);
        });
        return columns.length ? columns : null;
    }

    /* Values come from data: they are only written with text(), attr() and css(), never as HTML */
    function newHeader(column) {
        return $('<div class="kb-col kb-col-header kb-json-col">')
            .attr({ parentheaderid: column.id, 'card-icon': column.icon || null, 'card-icon-color': column.color || null })
            .append($('<div class="kb-col-header-content">').css('border-top-color', column.color || '')
                .append($('<p class="title">').attr('title', column.text || column.id).text(column.text || column.id)));
    }

    function newColumn(column, $newItemLink) {
        var $container = $('<div class="kb-item-container">').attr('datastatus', column.id);
        var $content = $('<div class="kb-col-content">').css('border-left-color', column.color || '')
            .append($('<div class="kb-col-inner-header">').append($('<p class="title">').text(column.text || column.id)), $container);
        if ($newItemLink.length) {
            $container.addClass('kb-item-container-with-new-card');
            $content.append($('<div class="kb-new-item-region">').append(
                $newItemLink.clone().removeAttr('hidden class').append('<div class="kb-new-card"><i class="fa fa-plus"></i></div>')));
        }
        return $('<div class="kb-col kb-item-region kb-json-col">').append($content);
    }

    return {
        /* Replace the columns without reloading the page, then refresh the cards */
        setColumns: function (regionId, json) {
            var $board = $('#' + CSS.escape(regionId)).find('.s-g-container').addBack('.s-g-container').first();
            $board.attr('data-columns', typeof json === 'string' ? json : JSON.stringify(json));
            $board.trigger('kanbancolumnschange');
            return apex.region(regionId).refresh();
        },
        initialize: function ( parentID,dropitemajax,dropgroupajax) {
            
            var drakeItems = null;
            var drakeGroups = null;
            var scrollItems = null;
            var scrollGroups = null;
            var lastItemsData = [];
            var lastGroupsData = [];
            var parent = $( parentID);

            if (!parent.length || parent.data('kanbanInitialized')){
                return; 
            } 
            parent.data('kanbanInitialized', true);

            /* The view may be empty at first and its model can change over time, so it is never stored */
            function getModel(){
                var $view = parent.find('.kb-group-container').parent();
                return $view.length && $view.tableModelView('instance') ? $view.tableModelView('getModel') : null;
            }

            function columnHeader(colId){
                return byAttr(parent.find('[parentheaderid]'), 'parentheaderid', colId);
            }

            function findCard(cardId){
                return byAttr(parent.find('.kb-items').not('.gu-mirror'), 'data-id', cardId);
            }

            function findColumn(colId, groupId){
                var $group = byAttr(parent.find('.reportgroup'), 'data-group-id', groupId);
                return byAttr(($group.length ? $group : parent).find('.kb-item-container'), 'datastatus', colId);
            }

            var columns = null;

            function readColumns(){
                var source = parent.attr('data-columns');
                parent.find('.kb-config-error').remove();
                /* APEX drops the attribute when its page item is empty: a board with Status1 to Status10 has headers */
                if (source == null && parent.find('.kb-col-header').not('.kb-first-group-header').length) {
                    return;
                }
                columns = parseColumns(source || '');
                parent.toggleClass('kb-json', !!columns);
                parent.find('.kb-json-col').remove();
                if (columns) {
                    parent.find('.kb-col-header').not('.kb-first-group-header').remove();
                    parent.children('.kb-row').first().append(columns.map(newHeader));
                } else {
                    parent.prepend($('<p class="kb-config-error" role="alert">').text('Kanban: no usable column. Check the Columns (JSON) attribute.'));
                }
            }

            /* The view renders the rows again after a refresh or a page change: add the missing columns */
            function buildColumns(){
                if (!columns) {
                    return;
                }
                parent.find('.reportgroup').each(function(){
                    var $group = $(this);
                    if ($group.children('.kb-json-col').length) {
                        return;
                    }
                    $group.children('.kb-item-region').remove();
                    var $newItemLink = $group.children('.kb-new-item-source');
                    var $columns = columns.map(function(column, index){
                        return newColumn(column, index === 0 ? $newItemLink : $());
                    });
                    var $card = $group.children('.kb-group-region');
                    if ($card.length) {
                        $card.after($columns);
                    } else {
                        $group.prepend($columns);
                    }
                });
            }

            function relocate(){
                buildColumns();
                var model = getModel();
                var unknown = new Set();
                parent.find('[relocationneed]').each(function(){
                    var $itemContainer = $(this);
                    
                    var colId = $itemContainer.attr('datastatus'); 
                    var dataid = $itemContainer.attr('data-id'); 
                    
                    if(colId){
                        var $targetRegion = findColumn(colId, model?.getRecordValue(dataid,'APEX$CONTROL_BREAK_VALUE'));
                        
                        if($targetRegion.length){
                            $targetRegion.first().append($itemContainer);

                            var $header = columnHeader(colId);
                            var cardicon = $header.attr('card-icon');
                            var cardcolor = $header.attr('card-icon-color');

                            var $icon = $(this).find('.card-header > i');

                            if (!$icon.hasClass('specific_icon')) {
                                $icon.addClass(cardicon);
                            }
                            
                            var $cardHeader = $(this).find('.card-header');

                            if (!$cardHeader.hasClass('specific_color')) {
                                $cardHeader.css('background', cardcolor);
                            }
                            
                            $itemContainer.removeAttr('relocationneed')
                            $itemContainer.css('display', '');
                        } else {
                            unknown.add(colId);
                        }
                    }
                    
                });
                if (unknown.size) {
                    apex.debug.warn('Kanban: cards hidden, no column for status ' + Array.from(unknown).join(', '));
                }
                
            }

            readColumns();
            relocate();
            
            parent.on('kanbancolumnschange', readColumns);

            /* dom-autoscroller only follows the innermost container (the column): scroll the board sideways here */
            var pointerX = 0;
            function scrollSideways(){
                if (!drakeItems.dragging) {
                    return;
                }
                var box = parent[0].getBoundingClientRect();
                var left = Math.max(box.left, 0);
                var right = Math.min(box.right, window.innerWidth);
                if (pointerX < left + 60) {
                    parent[0].scrollLeft -= 12;
                } else if (pointerX > right - 60) {
                    parent[0].scrollLeft += 12;
                }
                requestAnimationFrame(scrollSideways);
            }
            $(document).on('mousemove touchmove', function(event) {
                pointerX = (event.originalEvent.touches ? event.originalEvent.touches[0] : event).clientX;
            });

            addDragulaToItems();
            addDragulaToGroups();

            /* Delegated on the component container: bound once, still valid after a refresh or a page change */
            parent.on('click', '.kb-collapsable', function() {
                toggleGroup($(this).parent(), true);
            });
            /*
            On mobile this prevents the default page scrolling while dragging an item.
            https://github.com/bevacqua/dragula/issues/487
            */
            parent.on('touchmove', '.kb-items, .kb-group-region > .kb-card', function(event) {
                event.preventDefault();
            });

            parent.on( "tablemodelviewpagechange", function( event, data ) {
                relocate();
                [drakeItems, drakeGroups, scrollItems, scrollGroups].forEach(function(instance) {
                    if (instance) {
                        instance.destroy();
                    }
                });
                addDragulaToItems();
                addDragulaToGroups();
                
            } );

            function addDragulaToItems() {

                var sourceItemIndex = 0;
                var sourceItemSibling = null;
                drakeItems = dragula($(parent.find('.kb-item-container')).toArray(), {
                    direction: 'vertical',
                    revertOnSpill: true, 
                    accepts: function (el, target, source, sibling) {
                        return true;
                    },
                    mirrorContainer: parent[0]
                });
                lastItemsData = [];
                $(parent).find('.kb-items').each(function() {
                    var dataId = $(this).attr('data-id');
                    var status = $(this).attr('datastatus');
                    var groupid = $(this).closest('.reportgroup').attr('data-group-id');
                    // If id not exist in lastItemsData then add
                    if (dataId && !lastItemsData?.some(item => item.id === dataId)) {
                        lastItemsData.push({
                            "id": dataId,
                            "status": status,
                            "groupid":groupid
                        });
                    }
                });
                

                var containers = Array.from(parent[0].querySelectorAll('.kb-item-container'));
                scrollItems = autoScroll(
                    [window].concat(containers),
                    {
                        maxSpeed: 15,
                        margin: 150,
                        pixels: 7,
                        scrollWhenOutside: true,
                        autoScroll: function(){
                            return this.down && drakeItems.dragging;
                        }
                    }
                );

                drakeItems.on("drag", function (el, source) {
                    var _el = $(el);
                    var _source = $(source);

                    sourceItemIndex = _el.index();
                    var next = _el.next();
                    sourceItemSibling = next.length > 0 ? next : null;

                    var dragData = {
                        "itemId": _el.attr("data-id"),
                        "sourceGroupId": _source.closest('.kb-row').attr("data-group-id"),
                        "sourceColumnId": _source.attr("datastatus"),
                        "sourceItemIndex": sourceItemIndex
                    };

                    var cardData = lastItemsData.filter(function(e) {
                        
                        return e.id == _el.attr("data-id")
                    });

                    if(cardData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dragData]);
                        return;
                    }

                    if (columns) {
                        requestAnimationFrame(scrollSideways);
                    }
                    parent.trigger('kanbandrag', [dragData]);
                });
                drakeItems.on("drop", function (el, target, source, sibling) {
                    var _el = $(el);
                    var _target = $(target);
                    var _source = $(source);

                    var dropData = {
                        "itemId": _el.attr("data-id"),
                        "sourceGroupId": _source.closest('.kb-row').attr("data-group-id"),
                        "sourceColumnId": _source.attr("datastatus"),
                        "sourceItemIndex": sourceItemIndex,
                        "targetGroupId": _target.closest('.kb-row').attr("data-group-id"),
                        "targetColumnId": _target.attr("datastatus"),
                        "targetItemIndex": _el.index()
                    };

                    var cardData = lastItemsData.filter(function(e) {
                        
                        return e.id == _el.attr("data-id")
                    });

                    if(cardData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dropData]);
                        return;
                    }
                    
                    /* console.log("moved item " +
                        dropData.itemId + " from " +
                        dropData.sourceGroupId + "/" +
                        dropData.sourceColumnId + "/" + 
                        dropData.sourceItemIndex + " to " +
                        dropData.targetGroupId + "/" +
                        dropData.targetColumnId + "/" + 
                        dropData.targetItemIndex
                    ); */
                    /* Captured per drop: another card may be dragged before this call returns */
                    var nextItemId = sourceItemSibling ? sourceItemSibling.attr('data-id') : null;
                    
                    function rollback(sqlcode) {
                        /* The card may have been rendered again since the drop, or be on another page now */
                        var $card = findCard(dropData.itemId);
                        updateCardHeader($card.length ? $card : _el, dropData, true);
                        /* Updating the model makes APEX replace the card element: search it again */
                        $card = findCard(dropData.itemId);
                        if ($card.length) {
                            restorePosition($card, findColumn(dropData.sourceColumnId, dropData.sourceGroupId), findCard(nextItemId));
                        }
                        dropData.sqlcode = sqlcode;
                        parent.trigger('kanbandroperror', [dropData]);
                    }

                    updateCardHeader(_el, dropData);

                    if(dropitemajax){
                        apex.server.process(dropitemajax, 
                            {
                                x01: dropData.itemId,
                                x02: dropData.sourceGroupId,
                                x03: dropData.sourceColumnId,
                                x04: dropData.sourceItemIndex,
                                x05: dropData.targetGroupId,
                                x06: dropData.targetColumnId,
                                x07: dropData.targetItemIndex
                            }, {
                                success: function (d) {
                                    if(d?.success){
                                        parent.trigger('kanbanafterdrop', [dropData]);
                                    }
                                    else{
                                        rollback(d?.sqlcode);
                                    }
                                },
                                error: function () {
                                    rollback();
                                },
                                dataType: "json"
                            });
                    }

                    parent.trigger('kanbandrop', [dropData]);
                });
            }

            /* Put an element back before its former next sibling, or last when that sibling is gone */
            function restorePosition($element, $container, $next) {
                if ($next && $next.length && $container.length && $next.parent().is($container)) {
                    $element.insertBefore($next);
                } else {
                    $container.first().append($element);
                }
            }

            /* Keep the moved card in the model, for when the page is rendered from it again */
            function updateModel(_card, cardid, groupid) {
                var model = getModel();
                if (!model) {
                    return;
                }
                var wasEditable = model.getOption('editable');
                var wasTracking = model.getOption('trackChanges');

                /* The stored copy must be placed again by relocate() */
                _card.attr('relocationneed','')
                var modelnewvalue = _card[0].outerHTML;

                try {
                    /* The move is saved by the Ajax process: it must not count as an unsaved change,
                       nor discard the changes of a model that APEX itself made editable */
                    model.setOption('editable',true)
                    model.setOption('trackChanges',false)
                    model.setRecordValue(cardid,'APEX$ROW_CONTENT',modelnewvalue);
                    if (groupid !== undefined) {
                        model.setRecordValue(cardid,'APEX$CONTROL_BREAK_VALUE',groupid);
                    }
                } catch (e) {
                    /* The move must still be sent to the server */
                    apex.debug.warn('Kanban: model not updated for card ' + cardid, e);
                } finally {
                    model.setOption('trackChanges',wasTracking)
                    model.setOption('editable',wasEditable)
                    if (!wasEditable) {
                        model.clearChanges()
                    }
                }
                /* The view replaces the card element when its content changes in the model */
                _card.add(findCard(cardid)).removeAttr('relocationneed');
            }

            function updateCardHeader(_card,dropData,err) {
                
                var new_groupid = dropData.targetGroupId;
                var sourceGroupId = dropData.sourceGroupId;
                var cardid =  dropData.itemId;

                var groupid
                var new_status;

                if (err){
                    new_status = dropData.sourceColumnId;
                    groupid = dropData.sourceGroupId;
                } else{
                    groupid = dropData.targetGroupId;
                    new_status = dropData.targetColumnId;
                }

                var $header = columnHeader(new_status);
                var cardicon = $header.attr('card-icon');
                var cardcolor = $header.attr('card-icon-color');
                var $cardHeader = _card.find('.card-header');
                var $iconElement = $cardHeader.find('i');

                _card.attr('datastatus', new_status);

                if (!$iconElement.hasClass('specific_icon')) {
                    $iconElement.attr('class', '');
                    $iconElement.addClass('fa ' + cardicon);
                }

                if (!$cardHeader.hasClass('specific_color')) {
                    $cardHeader.css('background', cardcolor);
                }
                
                _card.removeClass('gu-transit');
                
                updateModel(_card, cardid, sourceGroupId != new_groupid ? groupid : undefined);
                
                lastItemsData.forEach(function(e) {
                    if (e.id == cardid) {
                        e.status = new_status; 
                        e.groupid = groupid;
                    }
                });
                
                
            }


            function addDragulaToGroups() {

                var sourceItemIndex = 0;
                var sourceItemSibling = null;

                drakeGroups = dragula($(parent.find('.kb-group-container')).toArray(), {
                    direction: 'vertical',
                    revertOnSpill: true, 
                    mirrorContainer: parent[0],
                    moves: function (el, container, handle) {
                        var groupcard = $(handle).closest('.kb-group-card');
                        return groupcard.length > 0;
                    }
                });
                lastGroupsData = [];
                $(parent).find('.reportgroup').each(function() {
                    var groupid = $(this).attr('data-group-id');
                    // If id not exist in lastItemsData then add
                    if (groupid && !lastGroupsData?.some(group => group.groupid === groupid)) {
                        lastGroupsData.push({
                            "groupid":groupid
                        });
                    }
                });
                var containers = Array.from(parent[0].querySelectorAll('.kb-group-container'));
                scrollGroups = autoScroll(
                    [window].concat(containers),
                    {
                        maxSpeed: 15,
                        margin: 150,
                        pixels: 7,
                        scrollWhenOutside: true,
                        autoScroll: function(){
                            return this.down && drakeGroups.dragging;
                        }
                    }
                );
                drakeGroups.on("drag", function (el, source) {
                    var _el = $(el);
                    sourceItemIndex = _el.index();
                    var next = _el.next();
                    sourceItemSibling = next.length > 0 ? next : null;

                    var dragData = {
                        "groupId": _el.attr("data-group-id"),
                        "sourceGroupIndex": sourceItemIndex
                    };

                    var groupData = lastGroupsData.filter(function(e) {
                        
                        return e.groupid == dragData.groupId
                    });

                    if(groupData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dragData]);
                        return;
                    }
                    /*
                    console.log("drag group " +
                        dragData.groupId + " from " +
                        dragData.sourceGroupIndex
                    );
                    */

                    parent.trigger('kanbandraggroup', [dragData]);
                });
                drakeGroups.on("drop", function (el, target, source, sibling) {
                    var _el = $(el);
                    var _target = $(target);
                    var _source = $(source);

                    var dropData = {
                        "groupId": _el.attr("data-group-id"),
                        "sourceGroupIndex": sourceItemIndex,
                        "targetGroupIndex": _el.index()
                    };

                    var groupData = lastGroupsData.filter(function(e) {
                        
                        return e.groupid == dropData.groupId
                    });

                    if(groupData.length == 0){
                        parent.trigger('kanbanmanualalterationdetected', [dropData]);
                        return;
                    }

                    /*
                    console.log("moved group " +
                        dropData.groupId + " from " +
                        dropData.sourceGroupIndex + " to " +
                        dropData.targetGroupIndex
                    );
                    */
                    var nextGroup = sourceItemSibling;

                    function rollback(sqlcode) {
                        restorePosition(_el, _source, nextGroup);
                        dropData.sqlcode = sqlcode;
                        parent.trigger('kanbandropgrouperror', [dropData]);
                    }

                    if(dropgroupajax){
                        apex.server.process(dropgroupajax, 
                            {
                                x01: dropData.groupId,
                                x02: dropData.sourceGroupIndex,
                                x03: dropData.targetGroupIndex
                            }, {
                                success: function (d) {
                                    if(d?.success){
                                        parent.trigger('kanbanafterdropgroup', [dropData]);
                                    }
                                    else{
                                        rollback(d?.sqlcode);
                                    }
                                },
                                error: function () {
                                    rollback();
                                },
                                dataType: "json"
                            });
                    }

                    parent.trigger('kanbandropgroup', [dropData]);
                });
            }

            
            
            /* parent.find(".kb-group-card > .kb-collapsable").click(function () {
                console.log(this)
                toggleGroup(this, true);
            }); */
            
            function toggleGroup(groupRow, triggerEvent) {
                groupRow.find(".kb-collapsable").toggle();
                groupRow.find(".card-footer").toggle();
                groupRow.parent().parent().find(".kb-item-region").toggle();
                var group = groupRow.parent();
                group.toggleClass("kb-collapsed");

                if (triggerEvent) {
                    var collapsedData = {
                        "groupId": groupRow.attr("data-group-id"),
                        "collapsed": group.hasClass("kb-collapsed")
                    };
                    parent.trigger('kanbangroupcollapsed', [collapsedData]);
                }
            }
        }
    }
})(apex.jQuery);